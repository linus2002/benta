import "server-only";
import { randomBytes } from "node:crypto";
import type { Tx } from "@/server/db";
import { AppError } from "@/server/errors";
import { notify } from "@/server/notifications/service";
import { bps } from "@/lib/money";
import { resolveCommissionBps } from "@/server/promotions/pricing";
import { assertTransition, ORDER_STATUS_LABEL, STOCK_HELD_STATUSES, type OrderActor } from "./state";
import type { OrderStatus } from "@/generated/prisma/enums";

/**
 * Low-level order operations. Every function here MUST be called inside a
 * transaction (`Tx`) so status, stock and ledger changes commit atomically.
 */

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function orderNumber(d = new Date()) {
  const ymd = d.toISOString().slice(2, 10).replace(/-/g, "");
  const rnd = [...randomBytes(6)].map((b) => ALPHABET[b % ALPHABET.length]).join("");
  return `PLK-${ymd}-${rnd}`;
}

const TIMESTAMP_FIELD: Partial<Record<OrderStatus, "paidAt" | "shippedAt" | "deliveredAt" | "completedAt" | "cancelledAt">> = {
  TO_PROCESS: "paidAt",
  SHIPPED: "shippedAt",
  DELIVERED: "deliveredAt",
  COMPLETED: "completedAt",
  CANCELLED: "cancelledAt",
};

/** Optimistic-concurrency transition: only updates if status is still `from`. */
export async function transition(
  tx: Tx,
  orderId: string,
  to: OrderStatus,
  actor: OrderActor,
  opts: { actorId?: string | null; note?: string; expectFrom?: OrderStatus[]; extra?: Record<string, unknown> } = {},
) {
  const order = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, status: true, number: true, buyerId: true, storeId: true } });
  if (!order) throw new AppError("Order not found.", "NOT_FOUND");
  if (opts.expectFrom && !opts.expectFrom.includes(order.status))
    throw new AppError(`Order is already ${ORDER_STATUS_LABEL[order.status].toLowerCase()}.`, "CONFLICT");
  try {
    assertTransition(order.status, to, actor);
  } catch {
    throw new AppError(`Can't move order from "${ORDER_STATUS_LABEL[order.status]}" to "${ORDER_STATUS_LABEL[to]}".`, "CONFLICT");
  }
  const ts = TIMESTAMP_FIELD[to];
  const res = await tx.order.updateMany({
    where: { id: orderId, status: order.status },
    data: { status: to, ...(ts ? { [ts]: new Date() } : {}), ...(opts.extra ?? {}) },
  });
  if (res.count !== 1) throw new AppError("Order was updated by someone else. Please refresh.", "CONFLICT");
  await tx.orderEvent.create({ data: { orderId, status: to, note: opts.note, actorId: opts.actorId ?? null } });
  return { ...order, from: order.status };
}

/** Return stock for an order's items. `fromReservation` = stock still held as unpaid reservation. */
export async function restock(tx: Tx, orderId: string, fromReservation: boolean, reason = "CANCEL_RELEASE") {
  const items = await tx.orderItem.findMany({ where: { orderId }, select: { variantId: true, quantity: true, productId: true } });
  for (const it of items) {
    await tx.productVariant.update({
      where: { id: it.variantId },
      data: { stock: { increment: it.quantity }, ...(fromReservation ? { reserved: { decrement: it.quantity } } : {}) },
    });
    await tx.stockMovement.create({ data: { variantId: it.variantId, delta: it.quantity, reason, refId: orderId } });
    // soldCount is incremented at placement, so always reverse it.
    await tx.product.update({ where: { id: it.productId }, data: { soldCount: { decrement: it.quantity } } });
  }
}

/** Cancel with stock release. Refund creation for paid orders is handled by caller (payments). */
export async function cancelOrderTx(tx: Tx, orderId: string, actor: OrderActor, actorId: string | null, reason: string) {
  const before = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } });
  if (!STOCK_HELD_STATUSES.includes(before.status)) throw new AppError("This order can no longer be cancelled.", "CONFLICT");
  const o = await transition(tx, orderId, "CANCELLED", actor, {
    actorId,
    note: reason,
    extra: { cancelReason: reason, cancelledBy: actor },
  });
  await restock(tx, orderId, before.status === "PENDING_PAYMENT");
  await tx.shipment.updateMany({ where: { orderId, status: { in: ["PENDING", "AWAITING_PICKUP"] } }, data: { status: "FAILED", failureReason: "Order cancelled" } });
  await tx.deliveryAssignment.updateMany({ where: { shipment: { orderId }, status: { in: ["OFFERED", "ACCEPTED"] } }, data: { status: "CANCELLED" } });
  return { ...o, wasPaid: before.status !== "PENDING_PAYMENT" };
}

/** Commission rate for an order's store/category (store override → category → default). */
export async function commissionBpsFor(tx: Tx, storeId: string, categoryId: string | null) {
  const [store, catRule, def] = await Promise.all([
    tx.store.findUnique({ where: { id: storeId }, select: { commissionBps: true } }),
    categoryId ? tx.commissionRule.findUnique({ where: { categoryId } }) : null,
    tx.commissionRule.findFirst({ where: { isDefault: true } }),
  ]);
  return resolveCommissionBps({ storeBps: store?.commissionBps ?? null, categoryBps: catRule?.rateBps ?? null, defaultBps: def?.rateBps ?? 500 });
}

/**
 * Mark order completed: credit seller ledger (net of commission), award loyalty
 * points, credit referral reward on buyer's first completed order.
 */
export async function completeOrderTx(tx: Tx, orderId: string, actor: OrderActor, actorId: string | null) {
  const o = await transition(tx, orderId, "COMPLETED", actor, { actorId });
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { items: { select: { product: { select: { categoryId: true } } } }, buyer: { select: { id: true, referredById: true } } },
  });
  const net = order.subtotal - order.discount;
  const rate = await commissionBpsFor(tx, order.storeId, order.items[0]?.product.categoryId ?? null);
  const commission = bps(net, rate);
  await tx.order.update({ where: { id: orderId }, data: { commission } });
  await tx.ledgerEntry.createMany({
    data: [
      { storeId: order.storeId, orderId, type: "ORDER_EARNING", amount: net, note: `Order ${order.number}` },
      { storeId: order.storeId, orderId, type: "COMMISSION", amount: -commission, note: `Platform fee ${(rate / 100).toFixed(1)}%` },
    ],
  });

  // Loyalty points
  const program = await tx.loyaltyProgram.findUnique({ where: { storeId: order.storeId } });
  if (program?.isEnabled) {
    const points = Math.floor((net / 100) * program.pointsPerPeso);
    if (points > 0) {
      const acc = await tx.loyaltyAccount.upsert({
        where: { storeId_userId: { storeId: order.storeId, userId: order.buyerId } },
        create: { storeId: order.storeId, userId: order.buyerId },
        update: {},
      });
      const lifetime = acc.lifetimePoints + points;
      const tier = lifetime >= program.platinumThreshold ? "PLATINUM" : lifetime >= program.goldThreshold ? "GOLD" : lifetime >= program.silverThreshold ? "SILVER" : "BRONZE";
      await tx.loyaltyAccount.update({ where: { id: acc.id }, data: { points: { increment: points }, lifetimePoints: lifetime, tier } });
      await tx.loyaltyTransaction.create({ data: { accountId: acc.id, points, reason: "PURCHASE", refId: orderId } });
    }
  }

  // Referral reward: first completed order of a referred buyer → referrer gets a platform voucher.
  if (order.buyer.referredById) {
    const completed = await tx.order.count({ where: { buyerId: order.buyerId, status: "COMPLETED" } });
    if (completed === 1) {
      const code = `REF-${orderNumber().slice(-6)}`;
      const v = await tx.voucher.create({
        data: {
          code, scope: "PLATFORM", title: "Referral reward ₱100 off", discountType: "FIXED", value: 10000, minSpend: 50000,
          usageLimit: 1, perUserLimit: 1, isPublic: false, startsAt: new Date(), endsAt: new Date(Date.now() + 60 * 86400_000),
        },
      });
      await tx.voucherClaim.create({ data: { voucherId: v.id, userId: order.buyer.referredById } });
      await notify({ userId: order.buyer.referredById, type: "PROMOTION", title: "You earned a referral reward 🎉", body: `Use code ${code} for ₱100 off your next order.`, link: "/account/vouchers" }, tx);
    }
  }
  await notify({ userId: order.buyerId, type: "ORDER", title: "Order completed", body: `Order ${order.number} is complete. Rate your items to help other shoppers!`, link: `/account/orders/${orderId}` }, tx);
  return o;
}
