import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications/service";
import { getSetting } from "@/server/settings";
import type { DiscountType, OrderStatus, Prisma, PromotionType } from "@/generated/prisma/client";

/** Seller-side store operations: dashboard, analytics, vouchers, promotions, finance, settings, staff. */

const REVENUE_STATUSES: OrderStatus[] = ["TO_PROCESS", "READY_TO_SHIP", "SHIPPED", "DELIVERED", "COMPLETED"];
const DAY = 86_400_000;

/** Daily series in Asia/Manila. */
async function dailySeries(storeId: string, days: number) {
  const since = new Date(Date.now() - days * DAY);
  const rows = await db.$queryRaw<{ day: string; revenue: bigint; orders: bigint }[]>`
    SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD') AS day,
           COALESCE(SUM("subtotal" - "discount"), 0) AS revenue, COUNT(*) AS orders
    FROM "Order"
    WHERE "storeId" = ${storeId} AND "createdAt" >= ${since} AND "status"::text = ANY(${REVENUE_STATUSES as string[]})
    GROUP BY 1 ORDER BY 1`;
  const map = new Map(rows.map((r) => [r.day, { revenue: Number(r.revenue), orders: Number(r.orders) }]));
  const out: { day: string; revenue: number; orders: number }[] = [];
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" });
  for (let i = days - 1; i >= 0; i--) {
    const day = fmt.format(new Date(Date.now() - i * DAY));
    out.push({ day, ...(map.get(day) ?? { revenue: 0, orders: 0 }) });
  }
  return out;
}

export async function sellerDashboard(storeId: string) {
  const [series, byStatus, lowStock, unanswered, pendingReturns, unreadChats, products, store] = await Promise.all([
    dailySeries(storeId, 30),
    db.order.groupBy({ by: ["status"], where: { storeId }, _count: true }),
    db.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*) FROM "ProductVariant" v JOIN "Product" p ON p."id" = v."productId" WHERE p."storeId" = ${storeId} AND p."status" = 'ACTIVE' AND v."isActive" AND v."stock" <= p."lowStockThreshold"`,
    db.productQuestion.count({ where: { product: { storeId }, answer: null } }),
    db.order.count({ where: { storeId, status: "RETURN_REQUESTED" } }),
    // Conversations whose latest message is from the buyer = awaiting the store's reply.
    db.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*) FROM "Conversation" c WHERE c."storeId" = ${storeId} AND (SELECT m."senderId" FROM "Message" m WHERE m."conversationId" = c."id" ORDER BY m."createdAt" DESC LIMIT 1) = c."buyerId"`,
    db.product.groupBy({ by: ["status"], where: { storeId }, _count: true }),
    db.store.findUniqueOrThrow({ where: { id: storeId }, select: { rating: true, ratingCount: true, followerCount: true, responseRate: true, status: true } }),
  ]);
  const c = Object.fromEntries(byStatus.map((s) => [s.status, s._count])) as Record<string, number>;
  const last7 = series.slice(-7).reduce((a, d) => ({ revenue: a.revenue + d.revenue, orders: a.orders + d.orders }), { revenue: 0, orders: 0 });
  const prev7 = series.slice(-14, -7).reduce((a, d) => ({ revenue: a.revenue + d.revenue, orders: a.orders + d.orders }), { revenue: 0, orders: 0 });
  return {
    series, last7, prev7, store,
    todo: { toProcess: c.TO_PROCESS ?? 0, readyToShip: c.READY_TO_SHIP ?? 0, returns: pendingReturns, unanswered, lowStock: Number(lowStock[0]?.count ?? 0), unreadChats: Number(unreadChats[0]?.count ?? 0), pendingReview: (products.find((p) => p.status === "PENDING_REVIEW")?._count ?? 0), rejected: (products.find((p) => p.status === "REJECTED")?._count ?? 0) },
  };
}

export async function sellerAnalytics(storeId: string, days: number) {
  const since = new Date(Date.now() - days * DAY);
  const [series, top, views, buyers, cancelled, total] = await Promise.all([
    dailySeries(storeId, days),
    db.orderItem.groupBy({ by: ["productId", "productName"], where: { order: { storeId, createdAt: { gte: since }, status: { in: REVENUE_STATUSES } } }, _sum: { lineTotal: true, quantity: true }, orderBy: { _sum: { lineTotal: "desc" } }, take: 10 }),
    db.product.aggregate({ where: { storeId }, _sum: { viewCount: true } }),
    db.order.groupBy({ by: ["buyerId"], where: { storeId, createdAt: { gte: since }, status: { in: REVENUE_STATUSES } }, _count: true }),
    db.order.count({ where: { storeId, createdAt: { gte: since }, status: "CANCELLED" } }),
    db.order.count({ where: { storeId, createdAt: { gte: since } } }),
  ]);
  const revenue = series.reduce((a, d) => a + d.revenue, 0);
  const orders = series.reduce((a, d) => a + d.orders, 0);
  return {
    series, revenue, orders, aov: orders ? Math.round(revenue / orders) : 0,
    buyers: buyers.length, repeatBuyers: buyers.filter((b) => b._count > 1).length,
    cancelRate: total ? cancelled / total : 0, totalViews: views._sum.viewCount ?? 0,
    top: top.map((t) => ({ productId: t.productId, name: t.productName, revenue: t._sum.lineTotal ?? 0, units: t._sum.quantity ?? 0 })),
  };
}

// ── Vouchers ───────────────────────────────────────────────────────

export type VoucherInput = { code: string; title: string; discountType: DiscountType; value: number; maxDiscount?: number | null; minSpend: number; usageLimit?: number | null; perUserLimit: number; isPublic: boolean; startsAt: Date; endsAt: Date };

export async function listStoreVouchers(storeId: string) {
  return db.voucher.findMany({ where: { storeId, scope: "STORE" }, orderBy: [{ isActive: "desc" }, { endsAt: "desc" }], take: 100 });
}

export async function createStoreVoucher(storeId: string, actorId: string, v: VoucherInput) {
  const code = v.code.trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,20}$/.test(code)) throw new AppError("Code: 4–20 letters, numbers or dashes.", "VALIDATION", { code: ["4–20 letters, numbers or dashes"] });
  if (v.endsAt <= v.startsAt) throw new AppError("End must be after start.", "VALIDATION", { endsAt: ["Must be after start"] });
  if (v.discountType === "PERCENT" && (v.value < 100 || v.value > 9000)) throw new AppError("Percent off must be 1–90%.", "VALIDATION", { value: ["1–90%"] });
  if (v.discountType === "FIXED" && v.value < 100) throw new AppError("Amount off must be at least ₱1.", "VALIDATION", { value: ["At least ₱1"] });
  if (v.discountType === "FIXED" && v.minSpend && v.value >= v.minSpend) throw new AppError("Amount off must be less than the minimum spend.", "VALIDATION", { value: ["Must be below minimum spend"] });
  if (await db.voucher.findUnique({ where: { code } })) throw new AppError("That code is taken.", "VALIDATION", { code: ["Already used"] });
  const created = await db.voucher.create({ data: { ...v, code, scope: "STORE", storeId, value: v.discountType === "FREE_SHIPPING" ? 0 : v.value } });
  await audit({ actorId, action: "voucher.create", entityType: "Voucher", entityId: created.id });
  return created;
}

export async function setVoucherActive(storeId: string, actorId: string, id: string, isActive: boolean) {
  const n = await db.voucher.updateMany({ where: { id, storeId }, data: { isActive } });
  if (!n.count) throw new AppError("Voucher not found.", "NOT_FOUND");
  await audit({ actorId, action: isActive ? "voucher.activate" : "voucher.deactivate", entityType: "Voucher", entityId: id });
}

// ── Promotions ─────────────────────────────────────────────────────

export type PromotionInput = {
  type: Extract<PromotionType, "FLASH_SALE" | "BUNDLE" | "BOGO">; name: string; description?: string | null; startsAt: Date; endsAt: Date;
  discountBps?: number | null; buyQty?: number | null; getQty?: number | null; bundleQty?: number | null; bundlePrice?: number | null;
  items: { productId: string; stockLimit?: number | null }[];
};

export async function listStorePromotions(storeId: string) {
  return db.promotion.findMany({ where: { storeId }, orderBy: [{ isActive: "desc" }, { startsAt: "desc" }], take: 100, include: { items: { include: { product: { select: { name: true } } } } } });
}

export async function createPromotion(storeId: string, actorId: string, p: PromotionInput) {
  if (p.endsAt <= p.startsAt) throw new AppError("End must be after start.", "VALIDATION", { endsAt: ["Must be after start"] });
  if (!p.items.length) throw new AppError("Pick at least one product.", "VALIDATION", { items: ["Required"] });
  const owned = await db.product.findMany({ where: { id: { in: p.items.map((i) => i.productId) }, storeId, status: "ACTIVE" }, select: { id: true } });
  if (owned.length !== p.items.length) throw new AppError("Only your active products can be added.", "VALIDATION", { items: ["Invalid product"] });
  if (p.type === "FLASH_SALE" && !(p.discountBps && p.discountBps >= 100 && p.discountBps <= 9000)) throw new AppError("Flash sale discount must be 1–90%.", "VALIDATION", { discountBps: ["1–90%"] });
  if (p.type === "BOGO" && !(p.buyQty && p.getQty && p.buyQty >= 1 && p.getQty >= 1)) throw new AppError("Set buy and get quantities.", "VALIDATION", { buyQty: ["Required"] });
  if (p.type === "BUNDLE" && !(p.bundleQty && p.bundleQty >= 2 && p.bundlePrice && p.bundlePrice > 0)) throw new AppError("Set bundle size (2+) and price.", "VALIDATION", { bundleQty: ["Required"] });
  if (p.type === "FLASH_SALE") {
    const overlap = await db.promotionItem.findFirst({ where: { productId: { in: p.items.map((i) => i.productId) }, promotion: { type: "FLASH_SALE", isActive: true, startsAt: { lt: p.endsAt }, endsAt: { gt: p.startsAt } } }, select: { product: { select: { name: true } } } });
    if (overlap) throw new AppError(`${overlap.product.name} is already in a flash sale during that time.`, "CONFLICT", { items: ["Overlapping flash sale"] });
  }
  const created = await db.promotion.create({
    data: {
      storeId, type: p.type, name: p.name.trim(), description: p.description || null, startsAt: p.startsAt, endsAt: p.endsAt,
      discountBps: p.type === "FLASH_SALE" ? p.discountBps : null, buyQty: p.type === "BOGO" ? p.buyQty : null, getQty: p.type === "BOGO" ? p.getQty : null,
      bundleQty: p.type === "BUNDLE" ? p.bundleQty : null, bundlePrice: p.type === "BUNDLE" ? p.bundlePrice : null,
      items: { create: p.items.map((i) => ({ productId: i.productId, stockLimit: p.type === "FLASH_SALE" ? (i.stockLimit ?? null) : null })) },
    },
  });
  await audit({ actorId, action: "promotion.create", entityType: "Promotion", entityId: created.id, metadata: { type: p.type } });
  return created;
}

export async function setPromotionActive(storeId: string, actorId: string, id: string, isActive: boolean) {
  const n = await db.promotion.updateMany({ where: { id, storeId }, data: { isActive } });
  if (!n.count) throw new AppError("Promotion not found.", "NOT_FOUND");
  await audit({ actorId, action: isActive ? "promotion.activate" : "promotion.deactivate", entityType: "Promotion", entityId: id });
}

// ── Finance ────────────────────────────────────────────────────────

/** Available = ledger sum (payout requests are debited when requested and re-credited if rejected). */
export async function storeBalance(storeId: string) {
  const [sum, pendingOrders] = await Promise.all([
    db.ledgerEntry.aggregate({ where: { storeId }, _sum: { amount: true } }),
    db.order.aggregate({ where: { storeId, status: { in: ["TO_PROCESS", "READY_TO_SHIP", "SHIPPED", "DELIVERED"] } }, _sum: { subtotal: true, discount: true } }),
  ]);
  return { available: sum._sum.amount ?? 0, pending: (pendingOrders._sum.subtotal ?? 0) - (pendingOrders._sum.discount ?? 0) };
}

export async function storeLedger(storeId: string, page = 1) {
  const take = 25;
  const [items, total] = await Promise.all([
    db.ledgerEntry.findMany({ where: { storeId }, orderBy: { createdAt: "desc" }, take, skip: (page - 1) * take, include: { order: { select: { id: true, number: true } } } }),
    db.ledgerEntry.count({ where: { storeId } }),
  ]);
  return { items, page, pages: Math.max(1, Math.ceil(total / take)) };
}

export async function storePayouts(storeId: string) {
  return db.payout.findMany({ where: { storeId }, orderBy: { requestedAt: "desc" }, take: 50 });
}

export async function requestPayout(storeId: string, actorId: string, input: { amount: number; method: "GCASH" | "MAYA" | "BANK"; accountName: string; accountNumber: string; bankName?: string | null }) {
  const min = await getSetting("payouts.minimumAmount");
  if (input.amount < min) throw new AppError(`Minimum payout is ₱${(min / 100).toLocaleString("en-PH")}.`, "VALIDATION", { amount: ["Below minimum"] });
  if (input.method === "BANK" && !input.bankName) throw new AppError("Enter the bank name.", "VALIDATION", { bankName: ["Required"] });
  const payout = await db.$transaction(async (tx) => {
    // Serialize payout requests per store so two concurrent requests can't overdraw.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout:${storeId}`}))`;
    const open = await tx.payout.count({ where: { storeId, status: { in: ["REQUESTED", "APPROVED"] } } });
    if (open) throw new AppError("You already have a payout in progress.", "CONFLICT");
    const bal = await tx.ledgerEntry.aggregate({ where: { storeId }, _sum: { amount: true } });
    if (input.amount > (bal._sum.amount ?? 0)) throw new AppError("Amount exceeds your available balance.", "VALIDATION", { amount: ["Exceeds balance"] });
    const p = await tx.payout.create({ data: { storeId, amount: input.amount, method: input.method, accountName: input.accountName, accountNumber: input.accountNumber, bankName: input.bankName || null } });
    await tx.ledgerEntry.create({ data: { storeId, payoutId: p.id, type: "PAYOUT", amount: -input.amount, note: `Payout request (${input.method})` } });
    return p;
  });
  await audit({ actorId, action: "payout.request", entityType: "Payout", entityId: payout.id, metadata: { amount: input.amount } });
  const admins = await db.user.findMany({ where: { roles: { has: "ADMIN" }, status: "ACTIVE", adminMembership: { role: { permissions: { hasSome: ["*", "finance.payouts"] } } } }, select: { id: true } });
  for (const a of admins) await notify({ userId: a.id, type: "SYSTEM", title: "Payout requested", body: `₱${(input.amount / 100).toLocaleString("en-PH")} via ${input.method}`, link: "/admin/payouts" });
  return payout;
}

// ── Settings & staff ───────────────────────────────────────────────

export async function updateStoreProfile(storeId: string, actorId: string, data: Prisma.StoreUpdateInput) {
  const s = await db.store.update({ where: { id: storeId }, data });
  await audit({ actorId, action: "store.update", entityType: "Store", entityId: storeId });
  return s;
}

export async function listStaff(storeId: string) {
  return db.storeStaff.findMany({ where: { storeId }, include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } }, orderBy: { createdAt: "asc" } });
}

export async function addStaff(storeId: string, actorId: string, input: { email: string; role: "MANAGER" | "STAFF"; permissions: string[] }) {
  const user = await db.user.findUnique({ where: { email: input.email.toLowerCase() }, select: { id: true, name: true } });
  if (!user) throw new AppError("No account with that email. Ask them to sign up first.", "VALIDATION", { email: ["Not found"] });
  const store = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { ownerId: true, name: true } });
  if (user.id === store.ownerId) throw new AppError("That's the store owner.", "VALIDATION", { email: ["Owner"] });
  if (!input.permissions.length) throw new AppError("Give at least one permission.", "VALIDATION", { permissions: ["Required"] });
  const s = await db.storeStaff.upsert({ where: { storeId_userId: { storeId, userId: user.id } }, create: { storeId, userId: user.id, role: input.role, permissions: input.permissions }, update: { role: input.role, permissions: input.permissions } });
  await audit({ actorId, action: "store.staff.upsert", entityType: "StoreStaff", entityId: s.id, metadata: { userId: user.id, permissions: input.permissions } });
  await notify({ userId: user.id, type: "SYSTEM", title: `You were added to ${store.name}`, body: "Open the Seller Center to get started.", link: "/seller" });
  return s;
}

export async function removeStaff(storeId: string, actorId: string, staffId: string) {
  const n = await db.storeStaff.deleteMany({ where: { id: staffId, storeId } });
  if (!n.count) throw new AppError("Staff member not found.", "NOT_FOUND");
  await audit({ actorId, action: "store.staff.remove", entityType: "StoreStaff", entityId: staffId });
}
