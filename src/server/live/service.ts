import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { publish } from "@/server/realtime";
import { notifyMany } from "@/server/notifications/service";
import type { LivestreamStatus } from "@/generated/prisma/enums";

/**
 * Live shopping. Video is delivered by an external streaming provider (any HLS
 * playback URL — e.g. Mux, Cloudflare Stream, AWS IVS); the seller streams with OBS
 * using `streamKey`. Comments, viewer counts, pinned products and live vouchers are
 * handled here and pushed over SSE (`live:<id>`).
 */

export async function listLivestreams(opts: { status?: LivestreamStatus | LivestreamStatus[]; storeId?: string; take?: number }) {
  const statuses = opts.status ? (Array.isArray(opts.status) ? opts.status : [opts.status]) : ["LIVE", "SCHEDULED"];
  return db.livestream.findMany({
    where: { status: { in: statuses as LivestreamStatus[] }, ...(opts.storeId ? { storeId: opts.storeId } : {}), store: { status: "ACTIVE" } },
    orderBy: [{ status: "asc" }, { scheduledAt: "asc" }],
    take: opts.take ?? 30,
    include: { store: { select: { name: true, slug: true, logoUrl: true } }, _count: { select: { products: true } } },
  });
}

export async function getLivestream(id: string) {
  return db.livestream.findUnique({
    where: { id },
    include: {
      store: { select: { id: true, name: true, slug: true, logoUrl: true, followerCount: true, ownerId: true } },
      products: {
        orderBy: { sortOrder: "asc" },
        include: { product: { select: { id: true, slug: true, name: true, basePrice: true, status: true, images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } }, variants: { where: { isActive: true }, select: { id: true, name: true, price: true, stock: true } } } } },
      },
      comments: { orderBy: { createdAt: "desc" }, take: 50, include: { user: { select: { name: true } } } },
      vouchers: { where: { isActive: true, endsAt: { gt: new Date() } }, select: { id: true, code: true, title: true, minSpend: true, usageLimit: true, usedCount: true } },
    },
  });
}

export async function postLiveComment(userId: string, livestreamId: string, body: string) {
  const text = body.trim().slice(0, 300);
  if (!text) throw new AppError("Say something!", "VALIDATION");
  const live = await db.livestream.findUnique({ where: { id: livestreamId }, select: { status: true } });
  if (live?.status !== "LIVE") throw new AppError("This stream isn't live.", "CONFLICT");
  const c = await db.liveComment.create({ data: { livestreamId, userId, body: text }, include: { user: { select: { name: true } } } });
  void publish(`live:${livestreamId}`, { type: "comment", comment: { id: c.id, body: c.body, user: c.user.name, createdAt: c.createdAt } });
  return c;
}

export async function claimLiveVoucher(userId: string, voucherId: string) {
  const v = await db.voucher.findUnique({ where: { id: voucherId }, include: { livestream: { select: { status: true } } } });
  if (!v || v.scope !== "LIVE" || !v.isActive) throw new AppError("Voucher not found.", "NOT_FOUND");
  if (v.livestream?.status !== "LIVE") throw new AppError("Live vouchers can only be claimed while the stream is live.", "CONFLICT");
  if (v.usageLimit != null && v.usedCount >= v.usageLimit) throw new AppError("All vouchers have been claimed.", "CONFLICT");
  await db.voucherClaim.upsert({ where: { voucherId_userId: { voucherId, userId } }, create: { voucherId, userId }, update: {} });
  return v.code;
}

// ── Seller controls ────────────────────────────────────────────────

export async function scheduleLivestream(storeId: string, input: { title: string; description?: string; coverUrl?: string; scheduledAt: Date; productIds: string[]; streamUrl?: string }) {
  const products = await db.product.findMany({ where: { id: { in: input.productIds }, storeId, status: "ACTIVE" }, select: { id: true } });
  if (!products.length) throw new AppError("Pick at least one active product to feature.", "VALIDATION", { productIds: ["Required"] });
  const live = await db.livestream.create({
    data: {
      storeId, title: input.title, description: input.description, coverUrl: input.coverUrl, scheduledAt: input.scheduledAt, streamUrl: input.streamUrl || null,
      streamKey: `live_${randomBytes(12).toString("hex")}`,
      products: { create: products.map((p, i) => ({ productId: p.id, sortOrder: i })) },
    },
  });
  return live;
}

async function ownLive(storeId: string, id: string) {
  const l = await db.livestream.findFirst({ where: { id, storeId } });
  if (!l) throw new AppError("Livestream not found.", "NOT_FOUND");
  return l;
}

export async function startLivestream(storeId: string, id: string) {
  const l = await ownLive(storeId, id);
  if (l.status !== "SCHEDULED") throw new AppError("Only scheduled streams can be started.", "CONFLICT");
  await db.livestream.update({ where: { id }, data: { status: "LIVE", startedAt: new Date(), viewerCount: 0 } });
  void publish(`live:${id}`, { type: "status", status: "LIVE" });
  const followers = await db.storeFollower.findMany({ where: { storeId }, select: { userId: true }, take: 5000 });
  const store = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { name: true } });
  await notifyMany(followers.map((f) => ({ userId: f.userId, type: "LIVE" as const, title: `${store.name} is live now 🔴`, body: l.title, link: `/live/${id}` })));
}

export async function endLivestream(storeId: string, id: string) {
  const l = await ownLive(storeId, id);
  if (l.status !== "LIVE") throw new AppError("Stream isn't live.", "CONFLICT");
  await db.livestream.update({ where: { id }, data: { status: "ENDED", endedAt: new Date(), viewerCount: 0 } });
  await db.voucher.updateMany({ where: { livestreamId: id }, data: { isActive: false } });
  void publish(`live:${id}`, { type: "status", status: "ENDED" });
}

export async function cancelLivestream(storeId: string, id: string) {
  const l = await ownLive(storeId, id);
  if (l.status !== "SCHEDULED") throw new AppError("Only scheduled streams can be cancelled.", "CONFLICT");
  await db.livestream.update({ where: { id }, data: { status: "CANCELLED" } });
}

export async function pinLiveProduct(storeId: string, id: string, productId: string | null) {
  await ownLive(storeId, id);
  if (productId) {
    const lp = await db.livestreamProduct.findUnique({ where: { livestreamId_productId: { livestreamId: id, productId } } });
    if (!lp) throw new AppError("Product isn't part of this stream.", "VALIDATION");
  }
  await db.livestream.update({ where: { id }, data: { pinnedProductId: productId } });
  void publish(`live:${id}`, { type: "pin", productId });
}

export async function createLiveVoucher(storeId: string, id: string, input: { code: string; title: string; value: number; minSpend: number; usageLimit: number }) {
  const l = await ownLive(storeId, id);
  const v = await db.voucher.create({
    data: {
      code: input.code.toUpperCase(), scope: "LIVE", storeId, livestreamId: l.id, title: input.title, discountType: "FIXED", value: input.value,
      minSpend: input.minSpend, usageLimit: input.usageLimit, perUserLimit: 1, isPublic: false, startsAt: new Date(), endsAt: new Date(Date.now() + 24 * 3600_000),
    },
  });
  void publish(`live:${id}`, { type: "voucher", voucher: { id: v.id, title: v.title, code: v.code } });
  return v;
}
