import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications/service";
import { moderateReview } from "@/server/reviews/service";
import { SETTING_DEFAULTS, setSetting, type SettingKey } from "@/server/settings";
import type { DiscountType, Prisma, ReportStatus, ReportTarget } from "@/generated/prisma/client";

const PAGE = 25;
const DAY = 86_400_000;
const paged = (total: number, page: number) => ({ page, pages: Math.max(1, Math.ceil(total / PAGE)), total });
const pg = (p?: number) => Math.max(1, p ?? 1);
const GMV_STATUSES = ["TO_PROCESS", "READY_TO_SHIP", "SHIPPED", "DELIVERED", "COMPLETED"];

// ── Dashboard ──────────────────────────────────────────────────────

export async function adminDashboard() {
  const since = new Date(Date.now() - 30 * DAY);
  const [rows, users, newUsers, stores, queues, commission, payoutsDue] = await Promise.all([
    db.$queryRaw<{ day: string; gmv: bigint; orders: bigint }[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD') AS day, COALESCE(SUM("total"), 0) AS gmv, COUNT(*) AS orders
      FROM "Order" WHERE "createdAt" >= ${since} AND "status"::text = ANY(${GMV_STATUSES}) GROUP BY 1 ORDER BY 1`,
    db.user.count(),
    db.user.count({ where: { createdAt: { gte: new Date(Date.now() - 7 * DAY) } } }),
    db.store.count({ where: { status: "ACTIVE" } }),
    Promise.all([
      db.store.count({ where: { status: "PENDING" } }),
      db.riderProfile.count({ where: { isApproved: false } }),
      db.product.count({ where: { status: "PENDING_REVIEW" } }),
      db.dispute.count({ where: { status: { in: ["OPEN", "UNDER_REVIEW"] } } }),
      db.report.count({ where: { status: { in: ["OPEN", "INVESTIGATING"] } } }),
      db.payout.count({ where: { status: { in: ["REQUESTED", "APPROVED"] } } }),
      db.refund.count({ where: { OR: [{ status: "FAILED" }, { status: "PENDING", payment: { method: "COD" } }] } }),
      db.review.count({ where: { status: "FLAGGED" } }),
    ]),
    db.order.aggregate({ where: { completedAt: { gte: since } }, _sum: { commission: true } }),
    db.payout.aggregate({ where: { status: { in: ["REQUESTED", "APPROVED"] } }, _sum: { amount: true } }),
  ]);
  const map = new Map(rows.map((r) => [r.day, { gmv: Number(r.gmv), orders: Number(r.orders) }]));
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" });
  const series = Array.from({ length: 30 }, (_, i) => { const day = fmt.format(new Date(Date.now() - (29 - i) * DAY)); return { day, ...(map.get(day) ?? { gmv: 0, orders: 0 }) }; });
  const [stores_, riders, products, disputes, reports, payouts, refunds, flaggedReviews] = queues;
  return {
    series, gmv: series.reduce((a, d) => a + d.gmv, 0), orders: series.reduce((a, d) => a + d.orders, 0),
    users, newUsers, stores, commission: commission._sum.commission ?? 0, payoutsDue: payoutsDue._sum.amount ?? 0,
    queues: { stores: stores_, riders, products, disputes, reports, payouts, refunds, flaggedReviews },
  };
}

// ── Reports, fraud & content moderation ────────────────────────────

export async function listReports(opts: { status?: ReportStatus; fraud?: boolean; target?: ReportTarget; page?: number }) {
  const page = pg(opts.page);
  const where: Prisma.ReportWhereInput = {
    status: opts.status ?? { in: ["OPEN", "INVESTIGATING"] },
    ...(opts.fraud ? { isFraud: true } : {}),
    ...(opts.target ? { targetType: opts.target } : {}),
  };
  const [items, total] = await Promise.all([
    db.report.findMany({ where, orderBy: { createdAt: "asc" }, take: PAGE, skip: (page - 1) * PAGE, include: { reporter: { select: { name: true, email: true } } } }),
    db.report.count({ where }),
  ]);
  return { items: await withTargets(items), ...paged(total, page) };
}

/** Resolve a human label + admin link for each report's target. */
async function withTargets<T extends { targetType: ReportTarget; targetId: string }>(items: T[]) {
  const ids = (t: ReportTarget) => items.filter((i) => i.targetType === t).map((i) => i.targetId);
  const [users, stores, products, reviews, posts, messages] = await Promise.all([
    db.user.findMany({ where: { id: { in: ids("USER") } }, select: { id: true, name: true, status: true } }),
    db.store.findMany({ where: { id: { in: ids("STORE") } }, select: { id: true, name: true, status: true } }),
    db.product.findMany({ where: { id: { in: ids("PRODUCT") } }, select: { id: true, name: true, status: true } }),
    db.review.findMany({ where: { id: { in: ids("REVIEW") } }, select: { id: true, body: true, status: true } }),
    db.post.findMany({ where: { id: { in: ids("POST") } }, select: { id: true, body: true, status: true } }),
    db.message.findMany({ where: { id: { in: ids("MESSAGE") } }, select: { id: true, body: true, sender: { select: { id: true, name: true } } } }),
  ]);
  const idx = new Map<string, { label: string; href: string | null; state: string }>();
  users.forEach((u) => idx.set(`USER:${u.id}`, { label: u.name, href: `/admin/users/${u.id}`, state: u.status }));
  stores.forEach((s) => idx.set(`STORE:${s.id}`, { label: s.name, href: `/admin/sellers/${s.id}`, state: s.status }));
  products.forEach((p) => idx.set(`PRODUCT:${p.id}`, { label: p.name, href: `/admin/products/${p.id}`, state: p.status }));
  reviews.forEach((r) => idx.set(`REVIEW:${r.id}`, { label: (r.body ?? "(rating only)").slice(0, 120), href: null, state: r.status }));
  posts.forEach((p) => idx.set(`POST:${p.id}`, { label: p.body.slice(0, 120), href: `/feed/${p.id}`, state: p.status }));
  messages.forEach((m) => idx.set(`MESSAGE:${m.id}`, { label: `${m.sender.name}: ${(m.body ?? "").slice(0, 100)}`, href: `/admin/users/${m.sender.id}`, state: "" }));
  return items.map((i) => ({ ...i, target: idx.get(`${i.targetType}:${i.targetId}`) ?? { label: "(deleted)", href: null, state: "" } }));
}

export type ReportAction = "investigate" | "dismiss" | "hide" | "suspend";

/** "hide" = hide review/post or reject product; "suspend" = suspend user/store (or message sender). */
export async function handleReport(actorId: string, id: string, act: ReportAction, resolution: string) {
  const r = await db.report.findUniqueOrThrow({ where: { id } });
  if (!["OPEN", "INVESTIGATING"].includes(r.status)) throw new AppError("This report is already closed.", "CONFLICT");
  if (act !== "investigate" && resolution.trim().length < 5) throw new AppError("Add a short resolution note.", "VALIDATION", { resolution: ["Required"] });
  if (act === "hide") {
    if (r.targetType === "REVIEW") await moderateReview(r.targetId, "HIDDEN");
    else if (r.targetType === "POST") await db.post.update({ where: { id: r.targetId }, data: { status: "HIDDEN" } });
    else if (r.targetType === "PRODUCT") {
      const p = await db.product.update({ where: { id: r.targetId }, data: { status: "REJECTED", rejectionReason: resolution }, select: { name: true, store: { select: { ownerId: true } } } });
      await notify({ userId: p.store.ownerId, type: "SYSTEM", title: `"${p.name}" was taken down`, body: resolution, link: `/seller/products/${r.targetId}` });
    } else if (r.targetType === "MESSAGE") await db.message.update({ where: { id: r.targetId }, data: { body: "[removed by moderator]", attachments: [] } });
    else throw new AppError("Use suspend for users and stores.", "VALIDATION");
  }
  if (act === "suspend") {
    let userId: string | null = null;
    if (r.targetType === "STORE") {
      await db.store.update({ where: { id: r.targetId }, data: { status: "SUSPENDED", suspendedReason: resolution } });
      const s = await db.store.findUniqueOrThrow({ where: { id: r.targetId }, select: { ownerId: true, name: true } });
      await notify({ userId: s.ownerId, type: "SYSTEM", title: `${s.name} was suspended`, body: resolution, link: "/seller", email: true });
    } else if (r.targetType === "USER") userId = r.targetId;
    else if (r.targetType === "MESSAGE") userId = (await db.message.findUniqueOrThrow({ where: { id: r.targetId }, select: { senderId: true } })).senderId;
    else if (r.targetType === "POST") userId = (await db.post.findUniqueOrThrow({ where: { id: r.targetId }, select: { authorId: true } })).authorId;
    else if (r.targetType === "REVIEW") userId = (await db.review.findUniqueOrThrow({ where: { id: r.targetId }, select: { userId: true } })).userId;
    else throw new AppError("Use hide for products.", "VALIDATION");
    if (userId) {
      if (userId === actorId) throw new AppError("You can't suspend yourself.", "FORBIDDEN");
      await db.$transaction([db.user.update({ where: { id: userId }, data: { status: "SUSPENDED" } }), db.session.deleteMany({ where: { userId } })]);
    }
  }
  const status: ReportStatus = act === "investigate" ? "INVESTIGATING" : act === "dismiss" ? "DISMISSED" : "ACTIONED";
  await db.report.update({ where: { id }, data: { status, resolution: resolution || null, handledById: actorId, ...(status === "INVESTIGATING" ? {} : { resolvedAt: new Date() }) } });
  // Close duplicate reports against the same target in one go.
  if (status === "ACTIONED") await db.report.updateMany({ where: { targetType: r.targetType, targetId: r.targetId, status: { in: ["OPEN", "INVESTIGATING"] } }, data: { status, resolution, handledById: actorId, resolvedAt: new Date() } });
  await audit({ actorId, action: `report.${act}`, entityType: "Report", entityId: id, metadata: { target: `${r.targetType}:${r.targetId}`, resolution } });
  if (status !== "INVESTIGATING") await notify({ userId: r.reporterId, type: "SYSTEM", title: "Thanks for your report", body: status === "ACTIONED" ? "We reviewed it and took action." : "We reviewed it and found no violation.", link: "/notifications" });
}

export async function listFlaggedContent(kind: "reviews" | "posts", page = 1) {
  if (kind === "reviews") {
    const where: Prisma.ReviewWhereInput = { OR: [{ status: "FLAGGED" }, { status: "HIDDEN" }, { suspicionScore: { gte: 0.6 } }] };
    const [items, total] = await Promise.all([
      db.review.findMany({ where, orderBy: [{ status: "asc" }, { suspicionScore: "desc" }], take: PAGE, skip: (page - 1) * PAGE, include: { user: { select: { id: true, name: true } }, product: { select: { name: true, slug: true } } } }),
      db.review.count({ where }),
    ]);
    return { kind, reviews: items, posts: [], ...paged(total, page) };
  }
  const where: Prisma.PostWhereInput = { status: "HIDDEN" };
  const [items, total] = await Promise.all([
    db.post.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE, skip: (page - 1) * PAGE, include: { author: { select: { id: true, name: true } } } }),
    db.post.count({ where }),
  ]);
  return { kind, reviews: [], posts: items, ...paged(total, page) };
}

export async function setContentStatus(actorId: string, kind: "review" | "post", id: string, visible: boolean) {
  if (kind === "review") await moderateReview(id, visible ? "PUBLISHED" : "HIDDEN");
  else await db.post.update({ where: { id }, data: { status: visible ? "PUBLISHED" : "HIDDEN" } });
  await audit({ actorId, action: `${kind}.${visible ? "show" : "hide"}`, entityType: kind === "review" ? "Review" : "Post", entityId: id });
}

// ── Platform vouchers & banners ────────────────────────────────────

export async function listPlatformVouchers() {
  return db.voucher.findMany({ where: { scope: "PLATFORM" }, orderBy: { createdAt: "desc" }, take: 100 });
}

export async function createPlatformVoucher(actorId: string, v: { code: string; title: string; discountType: DiscountType; value: number; maxDiscount?: number | null; minSpend: number; usageLimit?: number | null; perUserLimit: number; isPublic: boolean; startsAt: Date; endsAt: Date }) {
  if (v.endsAt <= v.startsAt) throw new AppError("End must be after start.", "VALIDATION", { endsAt: ["Invalid"] });
  if (v.discountType === "PERCENT" && (v.value <= 0 || v.value > 9000)) throw new AppError("Percent must be 1–90%.", "VALIDATION", { value: ["1–90%"] });
  if (await db.voucher.findUnique({ where: { code: v.code } })) throw new AppError("Code already used.", "VALIDATION", { code: ["Taken"] });
  const created = await db.voucher.create({ data: { ...v, scope: "PLATFORM" } });
  await audit({ actorId, action: "voucher.platform.create", entityType: "Voucher", entityId: created.id, metadata: { code: v.code } });
  return created;
}

export async function setPlatformVoucherActive(actorId: string, id: string, isActive: boolean) {
  const n = await db.voucher.updateMany({ where: { id, scope: "PLATFORM" }, data: { isActive } });
  if (!n.count) throw new AppError("Voucher not found.", "NOT_FOUND");
  await audit({ actorId, action: isActive ? "voucher.activate" : "voucher.deactivate", entityType: "Voucher", entityId: id });
}

export async function listBanners() {
  return db.banner.findMany({ orderBy: [{ placement: "asc" }, { sortOrder: "asc" }] });
}

export async function saveBanner(actorId: string, b: { id?: string; title: string; subtitle?: string | null; imageUrl: string; link: string; placement: string; sortOrder: number; startsAt?: Date | null; endsAt?: Date | null; isActive: boolean }) {
  if (!/^\/(?!\/)/.test(b.link) && !/^https:\/\//.test(b.link)) throw new AppError("Link must be a site path (/…) or https URL.", "VALIDATION", { link: ["Invalid"] });
  if (b.startsAt && b.endsAt && b.endsAt <= b.startsAt) throw new AppError("End must be after start.", "VALIDATION", { endsAt: ["Invalid"] });
  const { id, ...data } = b;
  const saved = id ? await db.banner.update({ where: { id }, data }) : await db.banner.create({ data });
  await audit({ actorId, action: id ? "banner.update" : "banner.create", entityType: "Banner", entityId: saved.id });
  return saved;
}

export async function deleteBanner(actorId: string, id: string) {
  await db.banner.delete({ where: { id } });
  await audit({ actorId, action: "banner.delete", entityType: "Banner", entityId: id });
}

// ── Couriers ───────────────────────────────────────────────────────

export async function listCouriers() {
  const [couriers, volume] = await Promise.all([
    db.courier.findMany({ orderBy: { name: "asc" } }),
    db.shipment.groupBy({ by: ["courierCode"], where: { createdAt: { gte: new Date(Date.now() - 30 * DAY) } }, _count: true }),
  ]);
  const v = new Map(volume.map((x) => [x.courierCode, x._count]));
  return couriers.map((c) => ({ ...c, shipments30d: v.get(c.code) ?? 0 }));
}

export async function updateCourier(actorId: string, code: string, data: { name: string; isActive: boolean; baseFee: number; perKgFee: number; interIslandSurcharge: number; etaDaysMin: number; etaDaysMax: number; trackingUrl?: string | null }) {
  if (data.etaDaysMax < data.etaDaysMin) throw new AppError("Max ETA must be ≥ min ETA.", "VALIDATION", { etaDaysMax: ["Invalid"] });
  if (data.trackingUrl && !data.trackingUrl.includes("{tracking}")) throw new AppError("Tracking URL must contain {tracking}.", "VALIDATION", { trackingUrl: ["Missing {tracking}"] });
  if (!data.isActive && (await db.courier.count({ where: { isActive: true, code: { not: code } } })) === 0) throw new AppError("Keep at least one courier active.", "CONFLICT");
  await db.courier.update({ where: { code }, data });
  await audit({ actorId, action: "courier.update", entityType: "Courier", entityId: code, metadata: data });
}

// ── Audit log ──────────────────────────────────────────────────────

export async function listAuditLogs(opts: { action?: string; entityType?: string; actor?: string; entityId?: string; page?: number }) {
  const page = pg(opts.page);
  const where: Prisma.AuditLogWhereInput = {
    ...(opts.action ? { action: { startsWith: opts.action } } : {}),
    ...(opts.entityType ? { entityType: opts.entityType } : {}),
    ...(opts.entityId ? { entityId: opts.entityId } : {}),
    ...(opts.actor ? { actor: { email: { contains: opts.actor, mode: "insensitive" } } } : {}),
  };
  const [items, total, types] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, take: 50, skip: (page - 1) * 50, include: { actor: { select: { name: true, email: true } } } }),
    db.auditLog.count({ where }),
    db.auditLog.findMany({ distinct: ["entityType"], select: { entityType: true }, orderBy: { entityType: "asc" } }),
  ]);
  return { items, page, pages: Math.max(1, Math.ceil(total / 50)), total, entityTypes: types.map((t) => t.entityType) };
}

// ── Settings ───────────────────────────────────────────────────────

const PAYMENT_METHODS = ["COD", "GCASH", "MAYA", "CARD", "BANK_TRANSFER"];

export async function updateSettings(actorId: string, input: Partial<{ [K in SettingKey]: (typeof SETTING_DEFAULTS)[K] }>) {
  const v = { ...input };
  if (v["payments.enabledMethods"]) {
    v["payments.enabledMethods"] = v["payments.enabledMethods"].filter((m) => PAYMENT_METHODS.includes(m));
    if (!v["payments.enabledMethods"].length) throw new AppError("Keep at least one payment method on.", "VALIDATION", { "payments.enabledMethods": ["Required"] });
  }
  for (const k of ["orders.autoCompleteDays", "orders.returnWindowDays"] as const) if (v[k] != null && (v[k]! < 1 || v[k]! > 60)) throw new AppError("Must be 1–60 days.", "VALIDATION", { [k]: ["1–60"] });
  if (v["payouts.minimumAmount"] != null && v["payouts.minimumAmount"] < 0) throw new AppError("Must be ≥ 0.", "VALIDATION", { "payouts.minimumAmount": ["Invalid"] });
  for (const [k, value] of Object.entries(v)) if (value !== undefined && k in SETTING_DEFAULTS) await setSetting(k as SettingKey, value as Prisma.InputJsonValue, actorId);
  await audit({ actorId, action: "settings.update", entityType: "PlatformSetting", metadata: v as Prisma.InputJsonValue });
}
