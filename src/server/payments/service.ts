import "server-only";
import { db, type Tx } from "@/server/db";
import { AppError } from "@/server/errors";
import { paymentProvider, type WebhookEvent } from "@/lib/integrations/payments";
import { transition } from "@/server/orders/core";
import { notify } from "@/server/notifications/service";
import { failCheckout } from "@/server/checkout/service";
import { Prisma } from "@/generated/prisma/client";

/**
 * Process a verified provider webhook exactly once.
 * PaymentEvent(provider, providerEventId) is unique: duplicates are acknowledged and skipped.
 */
export async function handlePaymentWebhook(providerId: string, rawBody: string, headers: Headers) {
  const provider = paymentProvider(providerId);
  if (!provider) throw new AppError("Unknown provider", "NOT_FOUND");
  const evt = await provider.parseWebhook(rawBody, headers); // throws on bad signature

  const payment = await findPayment(providerId, evt);
  // Atomic dedupe on (provider, providerEventId): replays insert nothing and are acknowledged.
  const inserted = await db.paymentEvent.createMany({
    data: [{ provider: providerId, providerEventId: evt.eventId, type: evt.type, payload: evt.raw as Prisma.InputJsonValue, paymentId: payment?.id ?? null }],
    skipDuplicates: true,
  });
  if (inserted.count === 0) return { duplicate: true };
  if (!payment) return { ignored: "payment not found" };

  if (evt.type === "paid") {
    if (evt.amount != null && evt.amount !== payment.amount) {
      console.error(`[payments] amount mismatch for ${payment.id}: expected ${payment.amount}, got ${evt.amount}`);
      await db.payment.update({ where: { id: payment.id }, data: { failureReason: `Amount mismatch: received ${evt.amount}` } });
      return { error: "amount mismatch" };
    }
    await markCheckoutPaid(payment.id, evt.providerPaymentId ?? null);
  } else if (evt.type === "failed" || evt.type === "expired") {
    await failCheckout(payment.checkoutId, evt.type === "failed" ? "The payment was declined." : "Payment expired.", evt.type === "failed" ? "FAILED" : "EXPIRED");
  }
  await db.paymentEvent.update({ where: { provider_providerEventId: { provider: providerId, providerEventId: evt.eventId } }, data: { processedAt: new Date() } });
  return { ok: true };
}

async function findPayment(providerId: string, evt: WebhookEvent) {
  if (evt.paymentId) {
    const p = await db.payment.findUnique({ where: { id: evt.paymentId } });
    if (p && p.provider === providerId) return p;
  }
  if (evt.providerRef) return db.payment.findUnique({ where: { providerRef: evt.providerRef } });
  return null;
}

/** Mark paid → commit reservations → orders TO_PROCESS → notify sellers. Idempotent. */
export async function markCheckoutPaid(paymentId: string, providerPaymentId: string | null) {
  await db.$transaction(async (tx) => {
    const updated = await tx.payment.updateMany({
      where: { id: paymentId, status: { in: ["PENDING", "AUTHORIZED"] } },
      data: { status: "PAID", paidAt: new Date(), providerPaymentId },
    });
    if (updated.count === 0) {
      const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      if (p.status === "EXPIRED" || p.status === "FAILED") {
        // Paid after we already released the stock: flag for manual refund.
        await tx.payment.update({ where: { id: paymentId }, data: { failureReason: "Paid after expiry — refund required", providerPaymentId } });
        const admins = await tx.user.findMany({ where: { roles: { has: "ADMIN" } }, select: { id: true } });
        for (const a of admins) await notify({ userId: a.id, type: "PAYMENT", title: "Late payment needs refund", body: `Payment ${paymentId} was captured after expiry.`, link: `/admin/payments?q=${paymentId}` }, tx);
      }
      return;
    }
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { checkout: { include: { orders: { include: { items: true, store: { select: { ownerId: true } } } } } } } });
    for (const order of payment.checkout.orders) {
      if (order.status !== "PENDING_PAYMENT") continue;
      for (const it of order.items) {
        await tx.productVariant.update({ where: { id: it.variantId }, data: { reserved: { decrement: it.quantity } } });
      }
      await transition(tx, order.id, "TO_PROCESS", "SYSTEM", { note: "Payment confirmed" });
      await notify({ userId: order.store.ownerId, type: "ORDER", title: "New paid order", body: `Order ${order.number} is paid and ready to process.`, link: `/seller/orders/${order.id}` }, tx);
    }
    await tx.checkout.update({ where: { id: payment.checkoutId }, data: { reservationExpiresAt: null } });
    await notify({ userId: payment.checkout.userId, type: "PAYMENT", title: "Payment received", body: `We received your payment of ₱${(payment.amount / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}.`, link: "/account/orders", email: true }, tx);
  });
}

/**
 * Refund (part of) an order. For COD orders that were never collected no money moves;
 * for collected COD a manual refund record is created for finance to settle.
 */
export async function refundOrder(tx: Tx, orderId: string, amount: number, reason: string, processedById: string | null) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { checkout: { include: { payment: true } } } });
  const payment = order.checkout.payment;
  if (!payment) throw new AppError("No payment for this order.", "NOT_FOUND");
  if (amount <= 0 || amount > order.total) throw new AppError("Invalid refund amount.", "VALIDATION");

  const collected = payment.method === "COD" ? order.deliveredAt != null : payment.status === "PAID" || payment.status === "PARTIALLY_REFUNDED";
  if (!collected) return null; // nothing was paid

  const refund = await tx.refund.create({
    data: { orderId, paymentId: payment.id, amount, reason, status: "PROCESSING", processedById },
  });
  // Seller ledger reversal (only if earnings were already credited)
  const credited = await tx.ledgerEntry.findFirst({ where: { orderId, type: "ORDER_EARNING" } });
  if (credited) {
    await tx.ledgerEntry.create({ data: { storeId: order.storeId, orderId, type: "REFUND_DEBIT", amount: -Math.min(amount, order.subtotal - order.discount), note: `Refund for ${order.number}` } });
  }
  return refund;
}

/** Executes PROCESSING refunds at the provider. Called after the tx commits (and by cron for retries). */
export async function executePendingRefunds(refundIds?: string[]) {
  const refunds = await db.refund.findMany({
    where: { status: "PROCESSING", ...(refundIds ? { id: { in: refundIds } } : {}) },
    include: { payment: true, order: { select: { buyerId: true, number: true } } },
    take: 50,
  });
  for (const r of refunds) {
    try {
      let ref: string | null = null;
      if (r.payment && r.payment.method !== "COD") {
        const provider = paymentProvider(r.payment.provider);
        if (!provider || !r.payment.providerPaymentId) throw new Error("Provider payment id missing");
        ref = (await provider.refund({ providerPaymentId: r.payment.providerPaymentId, amount: r.amount, reason: r.reason })).refundRef;
      }
      await db.$transaction(async (tx) => {
        await tx.refund.update({ where: { id: r.id }, data: { status: r.payment?.method === "COD" ? "PENDING" : "COMPLETED", providerRef: ref, completedAt: r.payment?.method === "COD" ? null : new Date() } });
        if (r.payment) {
          const newRefunded = r.payment.refundedAmount + r.amount;
          await tx.payment.update({ where: { id: r.payment.id }, data: { refundedAmount: newRefunded, status: newRefunded >= r.payment.amount ? "REFUNDED" : "PARTIALLY_REFUNDED" } });
        }
        await notify({
          userId: r.order.buyerId, type: "REFUND",
          title: r.payment?.method === "COD" ? "Refund approved" : "Refund sent",
          body: r.payment?.method === "COD"
            ? `₱${(r.amount / 100).toFixed(2)} for order ${r.order.number} will be sent to you by our finance team.`
            : `₱${(r.amount / 100).toFixed(2)} for order ${r.order.number} was refunded to your original payment method.`,
          link: "/account/orders", email: true,
        }, tx);
      });
    } catch (e) {
      console.error("[refund] failed", r.id, e);
      await db.refund.update({ where: { id: r.id }, data: { status: "FAILED" } });
    }
  }
}
