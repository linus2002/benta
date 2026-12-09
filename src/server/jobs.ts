import "server-only";
import { db } from "@/server/db";
import { failCheckout } from "@/server/checkout/service";
import { completeOrderTx } from "@/server/orders/core";
import { executePendingRefunds } from "@/server/payments/service";
import { notify } from "@/server/notifications/service";
import { getActiveFlash } from "@/server/catalog/service";
import { flashPrice } from "@/server/promotions/pricing";
import { getSetting } from "@/server/settings";
import { sendEmail, sendSms } from "@/lib/integrations/messaging";
import { dispatchPendingPush } from "@/server/notifications/push";
import { resolveExpiredGroupBuys } from "@/server/groupbuy/service";
import { syncCourierShipments } from "@/server/shipping/service";

/** Background jobs. Each is idempotent and safe to run concurrently with itself. */

export async function releaseExpiredReservations() {
  const expired = await db.checkout.findMany({
    where: { reservationExpiresAt: { lt: new Date() }, payment: { status: "PENDING" } },
    select: { id: true },
    take: 200,
  });
  for (const c of expired) await failCheckout(c.id, "Payment was not completed within 30 minutes.", "EXPIRED");
  return { released: expired.length };
}

export async function autoCompleteDeliveredOrders() {
  const days = await getSetting("orders.autoCompleteDays");
  const orders = await db.order.findMany({
    where: { status: "DELIVERED", deliveredAt: { lt: new Date(Date.now() - days * 86400_000) }, disputes: { none: { status: { in: ["OPEN", "UNDER_REVIEW"] } } } },
    select: { id: true },
    take: 200,
  });
  let n = 0;
  for (const o of orders) {
    try {
      await db.$transaction((tx) => completeOrderTx(tx, o.id, "SYSTEM", null));
      n++;
    } catch (e) {
      console.error("[job:auto-complete]", o.id, e);
    }
  }
  return { completed: n };
}

/** Records price changes, alerts watchers on drops / back-in-stock. */
export async function processPriceWatches() {
  const watches = await db.priceWatch.findMany({
    include: { product: { select: { id: true, name: true, slug: true, basePrice: true, status: true, variants: { select: { stock: true } } } } },
    take: 2000,
  });
  const flash = await getActiveFlash([...new Set(watches.map((w) => w.productId))]);
  let alerts = 0;
  for (const w of watches) {
    if (w.product.status !== "ACTIVE") continue;
    const f = flash.get(w.productId);
    const price = f ? flashPrice(w.product.basePrice, f.discountBps) : w.product.basePrice;
    const hitTarget = w.targetPrice == null ? price < w.lastPrice : price <= w.targetPrice && price < w.lastPrice;
    if (hitTarget) {
      await notify({ userId: w.userId, type: "PRICE_DROP", title: "Price drop 📉", body: `${w.product.name} is now ₱${(price / 100).toLocaleString()} (was ₱${(w.lastPrice / 100).toLocaleString()}).`, link: `/product/${w.product.slug}`, email: true });
      alerts++;
    }
    if (price !== w.lastPrice) await db.priceWatch.update({ where: { id: w.id }, data: { lastPrice: price } });
    // Back-in-stock alerts are sent when a seller restocks (seller/inventory service).
  }
  return { checked: watches.length, alerts };
}

export async function lowStockAlerts() {
  const variants = await db.$queryRaw<{ id: string; name: string; stock: number; productId: string; productName: string; ownerId: string }[]>`
    SELECT v."id", v."name", v."stock", p."id" AS "productId", p."name" AS "productName", s."ownerId"
      FROM "ProductVariant" v JOIN "Product" p ON p."id" = v."productId" JOIN "Store" s ON s."id" = p."storeId"
     WHERE p."status" = 'ACTIVE' AND v."isActive" AND v."stock" <= p."lowStockThreshold"
     LIMIT 500`;
  const byOwner = new Map<string, typeof variants>();
  for (const v of variants) byOwner.set(v.ownerId, [...(byOwner.get(v.ownerId) ?? []), v]);
  for (const [ownerId, list] of byOwner) {
    const already = await db.notification.findFirst({ where: { userId: ownerId, type: "LOW_STOCK", createdAt: { gt: new Date(Date.now() - 20 * 3600_000) } } });
    if (already) continue;
    await notify({ userId: ownerId, type: "LOW_STOCK", title: `${list.length} variant(s) running low`, body: list.slice(0, 3).map((v) => `${v.productName} (${v.name}): ${v.stock} left`).join("; "), link: "/seller/inventory?filter=low" });
  }
  return { owners: byOwner.size, variants: variants.length };
}

export async function abandonedCartReminders() {
  const hours = await getSetting("marketing.abandonedCartHours");
  const cutoff = new Date(Date.now() - hours * 3600_000);
  const carts = await db.cart.findMany({
    where: { updatedAt: { lt: cutoff, gt: new Date(Date.now() - 7 * 86400_000) }, abandonedNotifiedAt: null, items: { some: {} }, user: { profile: { marketingOptIn: true } } },
    include: { _count: { select: { items: true } } },
    take: 500,
  });
  for (const c of carts) {
    await notify({ userId: c.userId, type: "PROMOTION", title: "You left something in your cart 🛒", body: `${c._count.items} item(s) are waiting. Stocks are limited — check out before they sell out!`, link: "/cart", email: true });
    await db.cart.update({ where: { id: c.id }, data: { abandonedNotifiedAt: new Date() } });
  }
  return { reminded: carts.length };
}

export async function dispatchOutboundNotifications() {
  const push = await dispatchPendingPush();
  const pending = await db.notificationDelivery.findMany({ where: { channel: { in: ["EMAIL", "SMS"] }, status: "PENDING", attempts: { lt: 5 } }, orderBy: { createdAt: "asc" }, take: 100 });
  let sent = 0;
  for (const d of pending) {
    try {
      if (d.channel === "EMAIL") await sendEmail(d.to, d.subject ?? "Palengke", d.body);
      else if (d.channel === "SMS") await sendSms(d.to, d.body);
      await db.notificationDelivery.update({ where: { id: d.id }, data: { status: "SENT", sentAt: new Date(), attempts: { increment: 1 } } });
      sent++;
    } catch (e) {
      await db.notificationDelivery.update({ where: { id: d.id }, data: { attempts: { increment: 1 }, error: String(e).slice(0, 500), status: d.attempts + 1 >= 5 ? "FAILED" : "PENDING" } });
    }
  }
  return { sent, pending: pending.length, push };
}

export async function retryFailedRefunds() {
  const failed = await db.refund.findMany({ where: { status: "FAILED", createdAt: { gt: new Date(Date.now() - 7 * 86400_000) } }, select: { id: true }, take: 50 });
  await db.refund.updateMany({ where: { id: { in: failed.map((f) => f.id) } }, data: { status: "PROCESSING" } });
  await executePendingRefunds(failed.map((f) => f.id));
  return { retried: failed.length };
}

export async function cleanupExpired() {
  const [sessions, limits, codes] = await Promise.all([
    db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
    db.rateLimit.deleteMany({ where: { resetAt: { lt: new Date(Date.now() - 3600_000) } } }),
    db.verificationCode.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 86400_000) } } }),
  ]);
  return { sessions: sessions.count, rateLimits: limits.count, verificationCodes: codes.count };
}

export const JOBS: Record<string, () => Promise<unknown>> = {
  "release-reservations": releaseExpiredReservations,
  "auto-complete": autoCompleteDeliveredOrders,
  "group-buys": resolveExpiredGroupBuys,
  "price-watch": processPriceWatches,
  "low-stock": lowStockAlerts,
  "abandoned-carts": abandonedCartReminders,
  "dispatch-notifications": dispatchOutboundNotifications,
  "courier-sync": syncCourierShipments,
  "retry-refunds": retryFailedRefunds,
  cleanup: cleanupExpired,
};
