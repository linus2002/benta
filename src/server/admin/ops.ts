import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications/service";
import { cancelOrderTx, completeOrderTx, transition } from "@/server/orders/core";
import { executePendingRefunds, refundOrder } from "@/server/payments/service";
import { slugify } from "@/lib/slug";
import type { DisputeStatus, OrderStatus, PaymentStatus, PayoutStatus, Prisma, ProductStatus, RefundStatus } from "@/generated/prisma/client";

const PAGE = 25;
const paged = (total: number, page: number) => ({ page, pages: Math.max(1, Math.ceil(total / PAGE)), total });
const pg = (p?: number) => Math.max(1, p ?? 1);

// ── Product moderation ─────────────────────────────────────────────

export async function listProductsAdmin(opts: { status?: ProductStatus; q?: string; page?: number }) {
  const page = pg(opts.page);
  const where: Prisma.ProductWhereInput = {
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.q ? { OR: [{ name: { contains: opts.q, mode: "insensitive" } }, { store: { name: { contains: opts.q, mode: "insensitive" } } }, { variants: { some: { sku: { equals: opts.q.toUpperCase() } } } }] } : {}),
  };
  const [items, total] = await Promise.all([
    db.product.findMany({
      where, orderBy: { updatedAt: opts.status === "PENDING_REVIEW" ? "asc" : "desc" }, take: PAGE, skip: (page - 1) * PAGE,
      select: { id: true, slug: true, name: true, status: true, basePrice: true, rejectionReason: true, updatedAt: true, isDemo: true, store: { select: { id: true, name: true } }, category: { select: { name: true, requiresAuthenticity: true } }, images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } },
    }),
    db.product.count({ where }),
  ]);
  return { items, ...paged(total, page) };
}

export async function getProductAdmin(id: string) {
  return db.product.findUnique({
    where: { id },
    include: {
      store: { select: { id: true, name: true, status: true, ownerId: true } }, category: { select: { name: true, requiresAuthenticity: true } }, brand: { select: { name: true } },
      images: { orderBy: { sortOrder: "asc" } }, variants: { orderBy: { createdAt: "asc" } }, specs: true, authenticity: true,
    },
  });
}

export async function reviewProduct(actorId: string, id: string, decision: "approve" | "reject" | "takedown", reason: string) {
  const p = await db.product.findUniqueOrThrow({ where: { id }, select: { status: true, name: true, slug: true, store: { select: { ownerId: true, status: true } } } });
  const from = { approve: ["PENDING_REVIEW", "REJECTED"], reject: ["PENDING_REVIEW"], takedown: ["ACTIVE"] }[decision];
  if (!from.includes(p.status)) throw new AppError(`Can't ${decision} a ${p.status.toLowerCase().replace("_", " ")} product.`, "CONFLICT");
  if (decision !== "approve" && reason.trim().length < 5) throw new AppError("Tell the seller what to fix.", "VALIDATION", { reason: ["Required"] });
  await db.product.update({ where: { id }, data: decision === "approve" ? { status: "ACTIVE", rejectionReason: null, publishedAt: new Date() } : { status: "REJECTED", rejectionReason: reason } });
  await audit({ actorId, action: `product.${decision}`, entityType: "Product", entityId: id, metadata: { reason } });
  await notify({
    userId: p.store.ownerId, type: "SYSTEM",
    title: decision === "approve" ? `"${p.name}" is live` : decision === "reject" ? `"${p.name}" needs changes` : `"${p.name}" was taken down`,
    body: decision === "approve" ? (p.store.status === "ACTIVE" ? "Buyers can now find it." : "It will be visible once your store is approved.") : reason,
    link: `/seller/products/${id}`,
  });
}

// ── Categories & commission ────────────────────────────────────────

export async function listCategoriesAdmin() {
  const [cats, rules] = await Promise.all([
    db.category.findMany({ orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { products: true, children: true } } } }),
    db.commissionRule.findMany(),
  ]);
  return { cats, defaultBps: rules.find((r) => r.isDefault)?.rateBps ?? 500, ruleByCat: new Map(rules.filter((r) => r.categoryId).map((r) => [r.categoryId!, r.rateBps])) };
}

export async function saveCategory(actorId: string, input: { id?: string; name: string; slug?: string; parentId?: string | null; icon?: string | null; sortOrder: number; isActive: boolean; requiresAuthenticity: boolean; commissionBps: number | null }) {
  const slug = slugify(input.slug || input.name);
  if (!slug) throw new AppError("Enter a name.", "VALIDATION", { name: ["Required"] });
  if (await db.category.findFirst({ where: { slug, ...(input.id ? { id: { not: input.id } } : {}) } })) throw new AppError("Slug is taken.", "VALIDATION", { slug: ["Taken"] });
  if (input.id && input.parentId === input.id) throw new AppError("A category can't be its own parent.", "VALIDATION", { parentId: ["Invalid"] });
  if (input.id && input.parentId) {
    // Walk up from the new parent to make sure we don't create a cycle.
    let cur: string | null = input.parentId;
    for (let i = 0; cur && i < 10; i++) {
      if (cur === input.id) throw new AppError("That would create a loop.", "VALIDATION", { parentId: ["Invalid"] });
      cur = (await db.category.findUnique({ where: { id: cur }, select: { parentId: true } }))?.parentId ?? null;
    }
  }
  if (input.commissionBps != null && (input.commissionBps < 0 || input.commissionBps > 5000)) throw new AppError("Commission must be 0–50%.", "VALIDATION", { commission: ["0–50%"] });
  const data = { name: input.name, slug, parentId: input.parentId || null, icon: input.icon || null, sortOrder: input.sortOrder, isActive: input.isActive, requiresAuthenticity: input.requiresAuthenticity, commissionBps: input.commissionBps };
  const c = await db.$transaction(async (tx) => {
    const c = input.id ? await tx.category.update({ where: { id: input.id }, data }) : await tx.category.create({ data });
    // Commission is resolved from CommissionRule at order completion; keep both in step.
    if (input.commissionBps == null) await tx.commissionRule.deleteMany({ where: { categoryId: c.id } });
    else await tx.commissionRule.upsert({ where: { categoryId: c.id }, create: { name: `Category: ${c.name}`, categoryId: c.id, rateBps: input.commissionBps }, update: { rateBps: input.commissionBps, name: `Category: ${c.name}` } });
    return c;
  });
  await audit({ actorId, action: input.id ? "category.update" : "category.create", entityType: "Category", entityId: c.id, metadata: data });
  return c;
}

export async function setDefaultCommission(actorId: string, bps: number) {
  if (bps < 0 || bps > 5000) throw new AppError("Commission must be 0–50%.", "VALIDATION", { rate: ["0–50%"] });
  const def = await db.commissionRule.findFirst({ where: { isDefault: true } });
  if (def) await db.commissionRule.update({ where: { id: def.id }, data: { rateBps: bps } });
  else await db.commissionRule.create({ data: { name: "Default", rateBps: bps, isDefault: true } });
  await audit({ actorId, action: "commission.default", entityType: "CommissionRule", metadata: { bps } });
}

// ── Orders ─────────────────────────────────────────────────────────

export async function listOrdersAdmin(opts: { status?: OrderStatus; q?: string; page?: number }) {
  const page = pg(opts.page);
  const where: Prisma.OrderWhereInput = {
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.q ? { OR: [{ number: { contains: opts.q.toUpperCase() } }, { buyer: { email: { contains: opts.q, mode: "insensitive" } } }, { store: { name: { contains: opts.q, mode: "insensitive" } } }, { shipment: { trackingNumber: opts.q } }] } : {}),
  };
  const [items, total] = await Promise.all([
    db.order.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE, skip: (page - 1) * PAGE, select: { id: true, number: true, status: true, total: true, createdAt: true, courierCode: true, buyer: { select: { name: true, email: true } }, store: { select: { name: true } }, checkout: { select: { paymentMethod: true } } } }),
    db.order.count({ where }),
  ]);
  return { items, ...paged(total, page) };
}

export async function getOrderAdmin(id: string) {
  return db.order.findUnique({
    where: { id },
    include: {
      buyer: { select: { id: true, name: true, email: true, phone: true } }, store: { select: { id: true, name: true, ownerId: true } },
      items: true, events: { orderBy: { createdAt: "desc" } }, refunds: { orderBy: { createdAt: "desc" } }, returnRequest: true,
      disputes: { orderBy: { createdAt: "desc" } }, shipment: { include: { events: { orderBy: { createdAt: "desc" } }, proof: true, assignments: { include: { rider: { include: { user: { select: { name: true } } } } } } } },
      checkout: { select: { paymentMethod: true, shippingAddress: true, payment: { select: { id: true, status: true, provider: true, amount: true, refundedAmount: true, paidAt: true } } } },
      ledgerEntries: { orderBy: { createdAt: "asc" } },
    },
  });
}

export async function adminCancelOrder(actorId: string, orderId: string, reason: string) {
  const refundIds: string[] = [];
  const order = await db.$transaction(async (tx) => {
    const o = await cancelOrderTx(tx, orderId, "ADMIN", actorId, reason);
    if (o.wasPaid) {
      const full = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
      const r = await refundOrder(tx, orderId, full.total, `Cancelled by admin: ${reason}`, actorId);
      if (r) refundIds.push(r.id);
    }
    await audit({ actorId, action: "order.cancel", entityType: "Order", entityId: orderId, metadata: { reason } }, tx);
    return tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { number: true, buyerId: true, store: { select: { ownerId: true } } } });
  });
  if (refundIds.length) await executePendingRefunds(refundIds);
  for (const uid of [order.buyerId, order.store.ownerId]) await notify({ userId: uid, type: "ORDER", title: `Order ${order.number} was cancelled`, body: `Cancelled by Palengke support: ${reason}`, link: uid === order.buyerId ? `/account/orders/${orderId}` : `/seller/orders/${orderId}` });
}

/** Refund (full or partial) outside the return flow, e.g. goodwill or dispute outcome. */
export async function adminRefund(actorId: string, orderId: string, amount: number, reason: string) {
  const refundIds: string[] = [];
  await db.$transaction(async (tx) => {
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { refunds: { where: { status: { not: "FAILED" } } }, returnRequest: true } });
    if (!["DELIVERED", "COMPLETED", "RETURN_REQUESTED", "RETURNED", "FAILED_DELIVERY", "SHIPPED"].includes(o.status)) throw new AppError(`Orders that are ${o.status.toLowerCase().replace("_", " ")} can't be refunded here.`, "CONFLICT");
    const already = o.refunds.reduce((a, r) => a + r.amount, 0);
    if (amount > o.total - already) throw new AppError(`At most ${(o.total - already) / 100} can still be refunded.`, "VALIDATION", { amount: ["Too high"] });
    const r = await refundOrder(tx, orderId, amount, reason, actorId);
    if (!r) throw new AppError("Nothing was collected for this order yet (unpaid / COD not delivered).", "CONFLICT");
    refundIds.push(r.id);
    if (already + amount >= o.total && (o.status === "RETURN_REQUESTED" || o.status === "RETURNED")) {
      await transition(tx, orderId, "REFUNDED", "ADMIN", { actorId, note: reason });
      if (o.returnRequest) await tx.returnRequest.update({ where: { id: o.returnRequest.id }, data: { status: "CLOSED" } });
    }
    await audit({ actorId, action: "order.refund", entityType: "Order", entityId: orderId, metadata: { amount, reason } }, tx);
  });
  await executePendingRefunds(refundIds);
}

// ── Payments, refunds & payouts ────────────────────────────────────

export async function listPayments(opts: { status?: PaymentStatus; q?: string; page?: number }) {
  const page = pg(opts.page);
  const where: Prisma.PaymentWhereInput = {
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.q ? { OR: [{ id: opts.q }, { providerRef: opts.q }, { providerPaymentId: opts.q }, { checkout: { user: { email: { contains: opts.q, mode: "insensitive" } } } }] } : {}),
  };
  const [items, total, sums] = await Promise.all([
    db.payment.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE, skip: (page - 1) * PAGE, include: { checkout: { select: { user: { select: { name: true, email: true } }, orders: { select: { id: true, number: true } } } } } }),
    db.payment.count({ where }),
    db.payment.groupBy({ by: ["status"], _sum: { amount: true }, _count: true }),
  ]);
  return { items, sums, ...paged(total, page) };
}

export async function listRefunds(opts: { status?: RefundStatus; page?: number }) {
  const page = pg(opts.page);
  const where: Prisma.RefundWhereInput = opts.status ? { status: opts.status } : {};
  const [items, total] = await Promise.all([
    db.refund.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE, skip: (page - 1) * PAGE, include: { order: { select: { id: true, number: true, buyer: { select: { name: true, email: true } } } }, payment: { select: { method: true, provider: true } } } }),
    db.refund.count({ where }),
  ]);
  return { items, ...paged(total, page) };
}

export async function retryRefund(actorId: string, id: string) {
  const n = await db.refund.updateMany({ where: { id, status: "FAILED" }, data: { status: "PROCESSING" } });
  if (!n.count) throw new AppError("Only failed refunds can be retried.", "CONFLICT");
  await audit({ actorId, action: "refund.retry", entityType: "Refund", entityId: id });
  await executePendingRefunds([id]);
  const r = await db.refund.findUniqueOrThrow({ where: { id } });
  if (r.status === "FAILED") throw new AppError("The provider rejected the refund again. Check the payment provider dashboard.", "CONFLICT");
}

/** COD refunds are paid out manually (GCash/bank); record the transfer reference. */
export async function markRefundSent(actorId: string, id: string, reference: string) {
  const r = await db.refund.findUniqueOrThrow({ where: { id }, include: { payment: true, order: { select: { buyerId: true, number: true } } } });
  if (r.status !== "PENDING" || r.payment?.method !== "COD") throw new AppError("Only pending COD refunds are sent manually.", "CONFLICT");
  await db.refund.update({ where: { id }, data: { status: "COMPLETED", providerRef: reference, completedAt: new Date() } });
  await audit({ actorId, action: "refund.sent", entityType: "Refund", entityId: id, metadata: { reference } });
  await notify({ userId: r.order.buyerId, type: "REFUND", title: "Refund sent", body: `₱${(r.amount / 100).toFixed(2)} for order ${r.order.number} was sent (ref ${reference}).`, link: "/account/orders", email: true });
}

export async function listPayoutsAdmin(opts: { status?: PayoutStatus; page?: number }) {
  const page = pg(opts.page);
  const where: Prisma.PayoutWhereInput = opts.status ? { status: opts.status } : {};
  const [items, total] = await Promise.all([
    db.payout.findMany({ where, orderBy: { requestedAt: opts.status === "REQUESTED" ? "asc" : "desc" }, take: PAGE, skip: (page - 1) * PAGE, include: { store: { select: { id: true, name: true } } } }),
    db.payout.count({ where }),
  ]);
  const riderIds = items.map((p) => p.riderId).filter((x): x is string => !!x);
  const riders = riderIds.length ? await db.user.findMany({ where: { id: { in: riderIds } }, select: { id: true, name: true } }) : [];
  const riderName = new Map(riders.map((r) => [r.id, r.name]));
  return { items: items.map((p) => ({ ...p, payee: p.store?.name ?? (p.riderId ? `Rider · ${riderName.get(p.riderId) ?? "unknown"}` : "—") })), ...paged(total, page) };
}

async function payoutOwner(p: { storeId: string | null; riderId: string | null }) {
  if (p.riderId) return { userId: p.riderId, link: "/rider/earnings" };
  const s = await db.store.findUniqueOrThrow({ where: { id: p.storeId! }, select: { ownerId: true } });
  return { userId: s.ownerId, link: "/seller/finance" };
}

export async function decidePayout(actorId: string, id: string, decision: "approve" | "paid" | "reject", note: string) {
  const p = await db.payout.findUniqueOrThrow({ where: { id } });
  const from: Record<string, PayoutStatus[]> = { approve: ["REQUESTED"], paid: ["REQUESTED", "APPROVED"], reject: ["REQUESTED", "APPROVED"] };
  if (!from[decision].includes(p.status)) throw new AppError(`Payout is already ${p.status.toLowerCase()}.`, "CONFLICT");
  if (decision === "paid" && note.trim().length < 4) throw new AppError("Enter the transfer reference.", "VALIDATION", { note: ["Required"] });
  if (decision === "reject" && note.trim().length < 5) throw new AppError("Give a reason.", "VALIDATION", { note: ["Required"] });
  await db.$transaction(async (tx) => {
    // Conditional update guards against two admins acting at once.
    const n = await tx.payout.updateMany({
      where: { id, status: p.status },
      data: decision === "approve" ? { status: "APPROVED", reviewedById: actorId }
        : decision === "paid" ? { status: "PAID", reference: note.trim(), processedAt: new Date(), reviewedById: actorId }
        : { status: "REJECTED", rejectionReason: note.trim(), processedAt: new Date(), reviewedById: actorId },
    });
    if (!n.count) throw new AppError("Someone else just updated this payout.", "CONFLICT");
    if (decision === "reject") await tx.ledgerEntry.create({ data: { storeId: p.storeId, riderId: p.riderId, payoutId: p.id, type: "ADJUSTMENT", amount: p.amount, note: "Payout rejected — amount returned to balance" } });
    await audit({ actorId, action: `payout.${decision}`, entityType: "Payout", entityId: id, metadata: { note, amount: p.amount } }, tx);
  });
  const o = await payoutOwner(p);
  const peso = `₱${(p.amount / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}`;
  const msg = { approve: [`Payout of ${peso} approved`, "We'll send it shortly."], paid: [`Payout of ${peso} sent 💸`, `Reference: ${note.trim()}`], reject: [`Payout of ${peso} was rejected`, `${note.trim()} The amount is back in your balance.`] }[decision];
  await notify({ userId: o.userId, type: "PAYMENT", title: msg[0], body: msg[1], link: o.link, email: decision !== "approve" });
}

// ── Disputes ───────────────────────────────────────────────────────

export async function listDisputes(opts: { status?: DisputeStatus; page?: number }) {
  const page = pg(opts.page);
  const where: Prisma.DisputeWhereInput = opts.status ? { status: opts.status } : { status: { in: ["OPEN", "UNDER_REVIEW"] } };
  const [items, total] = await Promise.all([
    db.dispute.findMany({ where, orderBy: { createdAt: "asc" }, take: PAGE, skip: (page - 1) * PAGE, include: { order: { select: { id: true, number: true, total: true, status: true, store: { select: { name: true } } } }, openedBy: { select: { name: true } } } }),
    db.dispute.count({ where }),
  ]);
  return { items, ...paged(total, page) };
}

export async function getDispute(id: string) {
  return db.dispute.findUnique({ where: { id }, include: { openedBy: { select: { id: true, name: true, email: true } }, order: { select: { id: true } } } });
}

export async function resolveDispute(actorId: string, id: string, input: { outcome: "review" | "buyer" | "seller"; resolution: string; refundAmount?: number }) {
  const d = await db.dispute.findUniqueOrThrow({ where: { id }, include: { order: { include: { store: { select: { ownerId: true } } } } } });
  if (!["OPEN", "UNDER_REVIEW"].includes(d.status)) throw new AppError("This dispute is already closed.", "CONFLICT");
  if (input.outcome === "review") {
    await db.dispute.update({ where: { id }, data: { status: "UNDER_REVIEW" } });
    await audit({ actorId, action: "dispute.review", entityType: "Dispute", entityId: id });
    await notify({ userId: d.openedById, type: "ORDER", title: "We're looking into your dispute", body: `Order ${d.order.number}`, link: `/account/orders/${d.orderId}` });
    return;
  }
  if (input.resolution.trim().length < 10) throw new AppError("Explain the decision (at least 10 characters).", "VALIDATION", { resolution: ["Too short"] });
  if (input.outcome === "buyer" && input.refundAmount) await adminRefund(actorId, d.orderId, input.refundAmount, `Dispute resolved for buyer: ${d.reason}`);
  await db.$transaction(async (tx) => {
    await tx.dispute.update({ where: { id }, data: { status: input.outcome === "buyer" ? "RESOLVED_BUYER" : "RESOLVED_SELLER", resolution: input.resolution, resolvedById: actorId, resolvedAt: new Date() } });
    if (input.outcome === "seller") {
      const o = await tx.order.findUniqueOrThrow({ where: { id: d.orderId }, include: { returnRequest: true } });
      if (o.status === "RETURN_REQUESTED") {
        if (o.returnRequest) await tx.returnRequest.update({ where: { id: o.returnRequest.id }, data: { status: "CLOSED" } });
        await completeOrderTx(tx, o.id, "ADMIN", actorId);
      }
    }
    await audit({ actorId, action: `dispute.resolve.${input.outcome}`, entityType: "Dispute", entityId: id, metadata: { resolution: input.resolution, refundAmount: input.refundAmount ?? 0 } }, tx);
  });
  const title = `Dispute for ${d.order.number} resolved in favor of the ${input.outcome}`;
  await notify({ userId: d.openedById, type: "ORDER", title, body: input.resolution, link: `/account/orders/${d.orderId}`, email: true });
  await notify({ userId: d.order.store.ownerId, type: "ORDER", title, body: input.resolution, link: `/seller/orders/${d.orderId}`, email: true });
}
