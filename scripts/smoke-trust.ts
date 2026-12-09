/**
 * Smoke test for fraud scoring, error monitoring, push queuing and recommendations
 * (dev only; local DB + dev server on :3100).
 *   npx tsx --conditions=react-server scripts/smoke-trust.ts
 * The throwaway buyer is flagged isDemo so `npm run db:purge-demo` removes it later.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const BASE = "http://localhost:3100";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("disabled in production");
  const { db } = await import("@/server/db");
  const cart = await import("@/server/cart/service");
  const checkout = await import("@/server/checkout/service");
  const fraud = await import("@/server/fraud/service");
  const ops = await import("@/server/admin/ops");
  const monitoring = await import("@/server/monitoring/errors");
  const push = await import("@/server/notifications/push");
  const { notify } = await import("@/server/notifications/service");
  const { getRecommendations } = await import("@/server/catalog/service");
  const cleanup: (() => Promise<unknown>)[] = [];

  try {
    // ── Fraud: brand-new account, large COD, reusing another buyer's address ──
    const victim = await db.address.findFirstOrThrow({ where: { user: { email: "buyer1@palengke.test" } } });
    const admin = await db.user.findUniqueOrThrow({ where: { email: "admin@palengke.test" } });
    const tag = randomUUID().slice(0, 8);
    const user = await db.user.create({
      data: { email: `risk-${tag}@example.test`, name: "Risky Buyer", passwordHash: "x", isDemo: true, phoneVerifiedAt: new Date(), profile: { create: {} }, cart: { create: {} } },
    });
    const addr = await db.address.create({ data: { userId: user.id, label: "Home", recipient: "Risky Buyer", phone: victim.phone, line1: victim.line1.toUpperCase() + ".", barangay: victim.barangay, city: victim.city, province: victim.province, region: victim.region, postalCode: victim.postalCode } });
    // A ₱10,000–15,000 COD order: large enough to count, under the ₱20,000 COD limit.
    const variant = await db.productVariant.findFirstOrThrow({ where: { isActive: true, stock: { gte: 5 }, price: { gte: 100_000, lte: 1_400_000 }, product: { status: "ACTIVE", store: { status: "ACTIVE", isOpen: true } } }, orderBy: { price: "desc" } });
    const qty = Math.min(variant.stock, Math.max(1, Math.ceil(1_000_000 / variant.price)));
    await cart.addToCart(user.id, variant.id, qty);
    const storeId = (await db.product.findUniqueOrThrow({ where: { id: variant.productId }, select: { storeId: true } })).storeId;
    const quote = await checkout.quoteCheckout(user.id, { addressId: addr.id, paymentMethod: "COD", shipping: { [storeId]: "STANDARD" }, storeVouchers: {} });
    assert.ok(quote.codAvailable, `COD unavailable (${quote.codBlockedReason}) for ₱${quote.grandTotal / 100}`);
    const method = "COD";
    const placed = await checkout.placeOrder(user, { addressId: addr.id, paymentMethod: method, shipping: { [storeId]: "STANDARD" }, storeVouchers: {}, idempotencyKey: randomUUID() });
    const order = await db.order.findFirstOrThrow({ where: { checkoutId: placed.checkoutId } });
    const codes = (order.riskReasons as { code: string }[]).map((r) => r.code);
    assert.ok(codes.includes("NEW_ACCOUNT") && codes.includes("SHARED_ADDRESS") && codes.includes("COD_LARGE"), `reasons: ${codes}`);
    assert.notEqual(order.riskLevel, "LOW", `score ${order.riskScore}`);
    console.log(`✓ fraud: ${method} order ${order.number} scored ${order.riskScore} (${order.riskLevel}): ${codes.join(", ")}`);

    const queue = await fraud.listRiskOrders({ tab: "open" });
    assert.ok(queue.items.some((o) => o.id === order.id), "order is in the admin risk queue");
    const links = await fraud.linkedAccounts(user.id);
    assert.ok(links.byAddress.includes(victim.userId), "linked to the account whose address was reused");
    await fraud.recordRiskDecision(admin.id, order.id, "CONFIRMED", "smoke test");
    await assert.rejects(fraud.recordRiskDecision(admin.id, order.id, "CLEARED"), /already reviewed/);
    await ops.adminCancelOrder(admin.id, order.id, "Fraud: smoke test");
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status, "CANCELLED");
    console.log("✓ fraud: shows in risk queue, linked accounts found, decision recorded once, order cancelled");

    // ── Error monitoring ─────────────────────────────────────────
    const marker = `SmokeError ${tag}`;
    cleanup.push(() => db.errorGroup.deleteMany({ where: { message: { contains: tag } } }));
    const boom = () => new Error(`${marker} for order 123`);
    await monitoring.captureError(boom(), { source: "server", path: "/smoke" });
    await monitoring.captureError(Object.assign(boom(), { message: `${marker} for order 456` }), { source: "server", path: "/smoke", userId: user.id });
    let g = await db.errorGroup.findFirstOrThrow({ where: { message: { contains: tag } } });
    assert.equal(g.count, 2, "same error with different ids groups together");
    assert.deepEqual(g.usersHit, [user.id]);
    // Alerts are rate-limited to one per hour per error; pretend the first alert was a while ago.
    await db.errorGroup.update({ where: { id: g.id }, data: { alertedAt: new Date(Date.now() - 2 * 3600_000) } });
    await monitoring.setErrorStatus(g.id, "RESOLVED");
    await monitoring.captureError(boom(), { source: "server", path: "/smoke" });
    g = await db.errorGroup.findUniqueOrThrow({ where: { id: g.id } });
    assert.equal(g.status, "OPEN", "a resolved error that comes back reopens");
    const alerted = await db.notification.count({ where: { userId: admin.id, link: `/admin/errors/${g.id}` } });
    assert.ok(alerted >= 2, "admins alerted on new + regression");
    cleanup.push(() => db.notification.deleteMany({ where: { link: `/admin/errors/${g.id}` } }));

    const res = await fetch(`${BASE}/api/errors`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify({ name: "TypeError", message: `${marker} in browser`, stack: "TypeError: x\n    at click (http://localhost:3100/_next/static/chunks/app.js:1:2)", path: "/cart" }) });
    assert.equal(res.status, 204);
    assert.ok(await db.errorGroup.findFirst({ where: { source: "client", message: { contains: tag } } }), "browser error recorded");
    const foreign = await fetch(`${BASE}/api/errors`, { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: "{}" });
    assert.equal(foreign.status, 403);
    console.log("✓ errors: grouped by cause, users counted, regression reopens + alerts, browser reports accepted, cross-site rejected");

    // ── Push queue ───────────────────────────────────────────────
    if (push.pushConfigured()) {
      const sub = await db.pushSubscription.create({ data: { userId: user.id, endpoint: `https://push.invalid/${tag}`, p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } });
      cleanup.push(() => db.pushSubscription.deleteMany({ where: { id: sub.id } }));
      await notify({ userId: user.id, type: "ORDER", title: "Smoke push", body: "hello", link: "/account/orders" });
      const queued = await db.notificationDelivery.findFirstOrThrow({ where: { channel: "PUSH", to: user.id }, orderBy: { createdAt: "desc" } });
      cleanup.push(() => db.notificationDelivery.deleteMany({ where: { channel: "PUSH", to: user.id } }));
      await push.dispatchPendingPush();
      const after = await db.notificationDelivery.findUniqueOrThrow({ where: { id: queued.id } });
      assert.notEqual(after.status, "PENDING", "dispatch claimed the delivery");
      const s = await db.pushSubscription.findUnique({ where: { id: sub.id } });
      assert.ok(!s || s.failures >= 1, "unreachable device is counted as a failure");
      console.log("✓ push: notification queued for subscribed devices and dispatched; unreachable devices tracked");
    } else console.log("- push skipped (no VAPID keys)");

    // ── Recommendations ──────────────────────────────────────────
    const buyer = await db.user.findUniqueOrThrow({ where: { email: "buyer1@palengke.test" } });
    const recs = await getRecommendations(buyer.id, 12);
    assert.ok(recs.length >= 6);
    const bought = new Set((await db.orderItem.findMany({ where: { order: { buyerId: buyer.id, status: { notIn: ["CANCELLED", "PENDING_PAYMENT"] } } }, select: { productId: true } })).map((i) => i.productId));
    assert.ok(recs.every((r) => !bought.has(r.id)), "never recommends what they already bought");
    console.log(`✓ recommendations: ${recs.length} picks for buyer1, none already purchased`);
  } finally {
    for (const fn of cleanup.reverse()) await fn().catch((e) => console.error("cleanup", e));
  }
  console.log("\nAll trust & engagement smoke checks passed.");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
