import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { cancelOrderTx, completeOrderTx, transition } from "./core";
import { RETURN_WINDOW_DAYS } from "./state";
import { notify } from "@/server/notifications/service";
import { executePendingRefunds, refundOrder } from "@/server/payments/service";
import { audit } from "@/server/audit";
import type { OrderStatus, Prisma } from "@/generated/prisma/client";
import { courierAdapters } from "@/lib/integrations/couriers";

export const BUYER_TABS: Record<string, OrderStatus[] | null> = {
  all: null,
  to_pay: ["PENDING_PAYMENT"],
  to_ship: ["TO_PROCESS", "READY_TO_SHIP"],
  to_receive: ["SHIPPED", "FAILED_DELIVERY", "DELIVERED"],
  completed: ["COMPLETED"],
  cancelled: ["CANCELLED"],
  returns: ["RETURN_REQUESTED", "RETURNED", "REFUNDED"],
};

export const SELLER_TABS: Record<string, OrderStatus[] | null> = {
  all: null,
  unpaid: ["PENDING_PAYMENT"],
  to_process: ["TO_PROCESS"],
  ready: ["READY_TO_SHIP"],
  shipped: ["SHIPPED", "FAILED_DELIVERY"],
  delivered: ["DELIVERED", "COMPLETED"],
  cancelled: ["CANCELLED"],
  returns: ["RETURN_REQUESTED", "RETURNED"],
  refunded: ["REFUNDED"],
};

const listInclude = {
  items: { take: 3, select: { productName: true, variantName: true, imageUrl: true, quantity: true, unitPrice: true } },
  _count: { select: { items: true } },
  store: { select: { name: true, slug: true } },
  checkout: { select: { paymentMethod: true, payment: { select: { status: true, checkoutUrl: true } } } },
} satisfies Prisma.OrderInclude;

export async function listBuyerOrders(userId: string, tab = "all", page = 1) {
  const statuses = BUYER_TABS[tab] ?? null;
  const where: Prisma.OrderWhereInput = { buyerId: userId, ...(statuses ? { status: { in: statuses } } : {}) };
  const take = 10;
  const [items, total] = await Promise.all([
    db.order.findMany({ where, orderBy: { createdAt: "desc" }, take, skip: (page - 1) * take, include: listInclude }),
    db.order.count({ where }),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / take)) };
}

export async function buyerOrderCounts(userId: string) {
  const rows = await db.order.groupBy({ by: ["status"], where: { buyerId: userId }, _count: true });
  const by = Object.fromEntries(rows.map((r) => [r.status, r._count])) as Record<string, number>;
  const sum = (s: OrderStatus[]) => s.reduce((a, x) => a + (by[x] ?? 0), 0);
  return { to_pay: sum(BUYER_TABS.to_pay!), to_ship: sum(BUYER_TABS.to_ship!), to_receive: sum(["SHIPPED", "FAILED_DELIVERY"]), to_review: await db.orderItem.count({ where: { order: { buyerId: userId, status: "COMPLETED" }, reviewed: false } }) };
}

export const orderDetailInclude = {
  items: { include: { product: { select: { slug: true } }, review: { select: { id: true, rating: true } } } },
  events: { orderBy: { createdAt: "asc" } },
  store: { select: { id: true, name: true, slug: true, logoUrl: true, ownerId: true, city: true, province: true, businessAddress: true } },
  buyer: { select: { id: true, name: true, email: true } },
  checkout: { select: { paymentMethod: true, shippingAddress: true, payment: true, id: true } },
  shipment: { include: { events: { orderBy: { createdAt: "desc" } }, proof: true, assignments: { where: { status: { in: ["ACCEPTED", "COMPLETED"] } }, include: { rider: { include: { user: { select: { name: true, phone: true } } } } } } } },
  returnRequest: true,
  refunds: true,
  disputes: true,
  storeVoucher: { select: { code: true } },
} satisfies Prisma.OrderInclude;

export async function getBuyerOrder(userId: string, orderId: string) {
  return db.order.findFirst({ where: { id: orderId, buyerId: userId }, include: orderDetailInclude });
}

// ── Buyer operations ───────────────────────────────────────────────

export async function buyerCancel(userId: string, orderId: string, reason: string) {
  const refundIds: string[] = [];
  await db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({ where: { id: orderId, buyerId: userId }, include: { store: { select: { ownerId: true } } } });
    if (!order) throw new AppError("Order not found.", "NOT_FOUND");
    if (!["PENDING_PAYMENT", "TO_PROCESS"].includes(order.status)) throw new AppError("The seller has already prepared this order. Contact them or request a return after delivery.", "CONFLICT");
    const r = await cancelOrderTx(tx, orderId, "BUYER", userId, reason);
    if (r.wasPaid) {
      const refund = await refundOrder(tx, orderId, order.total, `Buyer cancelled: ${reason}`, null);
      if (refund) refundIds.push(refund.id);
    }
    await notify({ userId: order.store.ownerId, type: "ORDER", title: "Order cancelled by buyer", body: `Order ${order.number} was cancelled: ${reason}`, link: `/seller/orders/${orderId}` }, tx);
  });
  if (refundIds.length) await executePendingRefunds(refundIds);
}

export async function buyerConfirmReceived(userId: string, orderId: string) {
  await db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({ where: { id: orderId, buyerId: userId } });
    if (!order) throw new AppError("Order not found.", "NOT_FOUND");
    await completeOrderTx(tx, orderId, "BUYER", userId);
  });
}

export async function requestReturn(userId: string, orderId: string, input: { reason: string; details?: string; evidence: string[] }) {
  await db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({ where: { id: orderId, buyerId: userId }, include: { store: { select: { ownerId: true } } } });
    if (!order) throw new AppError("Order not found.", "NOT_FOUND");
    if (order.status !== "DELIVERED") throw new AppError("Returns can be requested after delivery and before completing the order.", "CONFLICT");
    if (!order.deliveredAt || Date.now() - order.deliveredAt.getTime() > RETURN_WINDOW_DAYS * 86400_000)
      throw new AppError(`The ${RETURN_WINDOW_DAYS}-day return window has passed.`, "CONFLICT");
    await tx.returnRequest.create({
      data: { orderId, buyerId: userId, reason: input.reason, details: input.details, evidence: input.evidence, refundAmount: order.total - order.shippingFee + order.shippingDiscount },
    });
    await transition(tx, orderId, "RETURN_REQUESTED", "BUYER", { actorId: userId, note: input.reason });
    await notify({ userId: order.store.ownerId, type: "REFUND", title: "Return requested", body: `Buyer requested a return for ${order.number}: ${input.reason}`, link: `/seller/orders/${orderId}` }, tx);
  });
}

export async function openDispute(userId: string, orderId: string, reason: string, details: string) {
  const order = await db.order.findFirst({ where: { id: orderId, buyerId: userId }, include: { returnRequest: true, disputes: { where: { status: { in: ["OPEN", "UNDER_REVIEW"] } } } } });
  if (!order) throw new AppError("Order not found.", "NOT_FOUND");
  if (order.disputes.length) throw new AppError("A dispute is already open for this order.", "CONFLICT");
  if (!["RETURN_REQUESTED", "DELIVERED", "FAILED_DELIVERY", "SHIPPED"].includes(order.status))
    throw new AppError("Disputes can be opened for orders in transit, delivered, or with a return request.", "CONFLICT");
  const d = await db.dispute.create({ data: { orderId, openedById: userId, reason, details } });
  const admins = await db.user.findMany({ where: { roles: { has: "ADMIN" }, adminMembership: { role: { permissions: { hasSome: ["*", "disputes.manage"] } } } }, select: { id: true } });
  for (const a of admins) await notify({ userId: a.id, type: "SYSTEM", title: "New dispute", body: `Order ${order.number}: ${reason}`, link: `/admin/disputes/${d.id}` });
  return d;
}

// ── Seller operations ──────────────────────────────────────────────

export async function listStoreOrders(storeId: string, opts: { tab?: string; q?: string; page?: number }) {
  const statuses = SELLER_TABS[opts.tab ?? "all"] ?? null;
  const q = opts.q?.trim();
  const where: Prisma.OrderWhereInput = {
    storeId,
    ...(statuses ? { status: { in: statuses } } : {}),
    ...(q ? { OR: [{ number: { contains: q, mode: "insensitive" } }, { buyer: { name: { contains: q, mode: "insensitive" } } }, { items: { some: { productName: { contains: q, mode: "insensitive" } } } }] } : {}),
  };
  const take = 15;
  const page = Math.max(1, opts.page ?? 1);
  const [items, total, counts] = await Promise.all([
    db.order.findMany({ where, orderBy: { createdAt: "desc" }, take, skip: (page - 1) * take, include: { ...listInclude, buyer: { select: { name: true } }, shipment: { select: { trackingNumber: true, status: true, courierCode: true } } } }),
    db.order.count({ where }),
    db.order.groupBy({ by: ["status"], where: { storeId }, _count: true }),
  ]);
  const by = Object.fromEntries(counts.map((r) => [r.status, r._count])) as Record<string, number>;
  const tabCounts = Object.fromEntries(Object.entries(SELLER_TABS).map(([k, s]) => [k, s ? s.reduce((a, x) => a + (by[x] ?? 0), 0) : counts.reduce((a, r) => a + r._count, 0)]));
  return { items, total, page, pages: Math.max(1, Math.ceil(total / take)), tabCounts };
}

export async function getStoreOrder(storeId: string, orderId: string) {
  return db.order.findFirst({ where: { id: orderId, storeId }, include: orderDetailInclude });
}

export async function sellerCancel(storeId: string, actorId: string, orderId: string, reason: string) {
  const refundIds: string[] = [];
  // A pickup booked through a courier API must be called off first, or a driver still shows up.
  const booked = await db.shipment.findFirst({ where: { orderId, autoBooked: true, order: { storeId, status: "READY_TO_SHIP" } } });
  if (booked) {
    try {
      await courierAdapters[booked.courierCode]?.cancel?.(booked);
    } catch (e) {
      console.error("[courier:cancel]", booked.trackingNumber, e);
      throw new AppError(`${booked.courierCode} couldn't cancel the pickup (the driver may already be assigned). Contact ${booked.courierCode} first, then try again.`, "CONFLICT");
    }
  }
  await db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({ where: { id: orderId, storeId } });
    if (!order) throw new AppError("Order not found.", "NOT_FOUND");
    const r = await cancelOrderTx(tx, orderId, "SELLER", actorId, reason);
    if (r.wasPaid) {
      const refund = await refundOrder(tx, orderId, order.total, `Seller cancelled: ${reason}`, actorId);
      if (refund) refundIds.push(refund.id);
    }
    await notify({ userId: order.buyerId, type: "ORDER", title: "Order cancelled by seller", body: `Order ${order.number} was cancelled: ${reason}.${r.wasPaid ? " A full refund is on its way." : ""}`, link: `/account/orders/${orderId}`, email: true }, tx);
    await audit({ actorId, action: "order.seller_cancel", entityType: "Order", entityId: orderId, metadata: { reason } }, tx);
  });
  if (refundIds.length) await executePendingRefunds(refundIds);
}

export async function respondToReturn(storeId: string, actorId: string, orderId: string, approve: boolean, note: string) {
  await db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({ where: { id: orderId, storeId }, include: { returnRequest: true } });
    if (!order?.returnRequest) throw new AppError("Return request not found.", "NOT_FOUND");
    if (order.returnRequest.status !== "REQUESTED") throw new AppError("This return was already handled.", "CONFLICT");
    await tx.returnRequest.update({ where: { id: order.returnRequest.id }, data: { status: approve ? "APPROVED" : "REJECTED", sellerNote: note } });
    await notify({
      userId: order.buyerId, type: "REFUND",
      title: approve ? "Return approved" : "Return rejected",
      body: approve ? `Please ship the item back for order ${order.number}. ${note}` : `The seller rejected your return for ${order.number}: ${note}. You can escalate to Palengke support by opening a dispute.`,
      link: `/account/orders/${orderId}`, email: true,
    }, tx);
  });
}

export async function confirmReturnReceived(storeId: string, actorId: string, orderId: string) {
  const refundIds: string[] = [];
  await db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({ where: { id: orderId, storeId }, include: { returnRequest: true, items: true } });
    if (!order?.returnRequest || !["APPROVED", "ITEM_SHIPPED"].includes(order.returnRequest.status)) throw new AppError("No approved return to receive.", "CONFLICT");
    await tx.returnRequest.update({ where: { id: order.returnRequest.id }, data: { status: "ITEM_RECEIVED" } });
    await transition(tx, orderId, "RETURNED", "SELLER", { actorId });
    for (const it of order.items) {
      await tx.productVariant.update({ where: { id: it.variantId }, data: { stock: { increment: it.quantity } } });
      await tx.stockMovement.create({ data: { variantId: it.variantId, delta: it.quantity, reason: "RETURN", refId: orderId, actorId } });
    }
    const refund = await refundOrder(tx, orderId, order.returnRequest.refundAmount, `Return: ${order.returnRequest.reason}`, actorId);
    if (refund) refundIds.push(refund.id);
    await transition(tx, orderId, "REFUNDED", "SELLER", { actorId, note: "Refund issued" });
    await tx.returnRequest.update({ where: { id: order.returnRequest.id }, data: { status: "CLOSED" } });
  });
  if (refundIds.length) await executePendingRefunds(refundIds);
}
