/**
 * Rider flow smoke test against the local DB (dev only):
 *   COD same-day order (buyer2 → seller1's Makati store) → seller arranges shipment → offer to rider1
 *   → accept → picked up → out for delivery → failed attempt → re-pickup → proof of delivery
 *   → order DELIVERED + rider earning → payout request.
 * Leaves the delivered demo order in place (like smoke-checkout); removes the temp address/payout.
 *   RIDER_COOKIE="plk_session=…" npx tsx --conditions=react-server scripts/smoke-rider.ts
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("disabled in production");
  const { db } = await import("@/server/db");
  const cart = await import("@/server/cart/service");
  const { placeOrder } = await import("@/server/checkout/service");
  const shipping = await import("@/server/shipping/service");
  const rider = await import("@/server/rider/service");

  const buyer = await db.user.findUniqueOrThrow({ where: { email: "buyer2@palengke.test" } });
  const seller = await db.user.findUniqueOrThrow({ where: { email: "seller1@palengke.test" } });
  const r1 = await db.user.findUniqueOrThrow({ where: { email: "rider1@palengke.test" } });
  await db.riderProfile.update({ where: { userId: r1.id }, data: { isOnline: true } });
  const variant = await db.productVariant.findFirstOrThrow({
    where: { stock: { gte: 2 }, isActive: true, product: { status: "ACTIVE", store: { ownerId: seller.id, city: "Makati", status: "ACTIVE", isOpen: true } } },
    orderBy: { price: "asc" },
    include: { product: { select: { storeId: true } } },
  });
  const addr = await db.address.create({ data: { userId: buyer.id, label: "Smoke", recipient: "Smoke Recipient", phone: "09170000001", line1: "1 Ayala Ave", barangay: "San Lorenzo", city: "Makati", province: "Metro Manila", region: "NCR", postalCode: "1223", lat: 14.5547, lng: 121.0244 } });
  const cleanup: (() => Promise<unknown>)[] = [() => db.address.delete({ where: { id: addr.id } })];
  const page = async (path: string, expect?: string) => {
    if (!process.env.RIDER_COOKIE) return;
    const res = await fetch(`http://localhost:3100${path}`, { headers: { cookie: process.env.RIDER_COOKIE }, redirect: "manual" });
    const html = await res.text();
    assert.equal(res.status, 200, `${path} → ${res.status}`);
    if (expect) assert.ok(html.includes(expect), `${path} shows "${expect}"`);
  };

  try {
    await cart.setAllSelected(buyer.id, false);
    await cart.addToCart(buyer.id, variant.id, 1);
    const placed = await placeOrder(buyer, { addressId: addr.id, paymentMethod: "COD", shipping: { [variant.product.storeId]: "SAME_DAY" }, storeVouchers: {}, idempotencyKey: randomUUID() });
    const order = await db.order.findFirstOrThrow({ where: { checkoutId: placed.checkoutId } });
    assert.equal(order.courierCode, "INHOUSE");
    console.log(`✓ COD same-day order ${order.number} placed`);

    await shipping.arrangeShipment(order.storeId, seller.id, order.id);
    const offer = await db.deliveryAssignment.findFirstOrThrow({ where: { riderId: r1.id, shipment: { orderId: order.id } } });
    assert.equal(offer.status, "OFFERED");
    await page("/rider?tab=offers", order.number);
    console.log(`✓ seller arranged shipment → offer to rider1 (fee ₱${offer.fee / 100})`);

    await shipping.respondToAssignment(r1.id, offer.id, true);
    await assert.rejects(shipping.respondToAssignment(r1.id, offer.id, true), /no longer available/);
    await shipping.riderUpdateStatus(r1.id, offer.id, "PICKED_UP", { lat: 14.556, lng: 121.023 });
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status, "SHIPPED");
    await assert.rejects(shipping.riderUpdateStatus(r1.id, offer.id, "PICKED_UP", {}), /Can't mark/);
    await shipping.riderUpdateStatus(r1.id, offer.id, "OUT_FOR_DELIVERY", {});
    await page(`/rider/deliveries/${offer.id}`, "Proof of delivery");
    console.log("✓ accept → picked up (order SHIPPED) → out for delivery; invalid transition rejected");

    await shipping.riderUpdateStatus(r1.id, offer.id, "FAILED", { note: "Recipient not available" });
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status, "FAILED_DELIVERY");
    await shipping.riderUpdateStatus(r1.id, offer.id, "PICKED_UP", {});
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status, "SHIPPED");
    console.log("✓ failed attempt → FAILED_DELIVERY → re-attempt → SHIPPED");

    const before = (await shipping.riderEarnings(r1.id)).balance;
    await shipping.riderCompleteDelivery(r1.id, offer.id, { photoUrl: "/img/ph/pod?w=600", recipientName: "Smoke Recipient", lat: 14.5547, lng: 121.0244 });
    const done = await db.order.findUniqueOrThrow({ where: { id: order.id }, include: { shipment: { include: { proof: true } } } });
    assert.equal(done.status, "DELIVERED");
    assert.ok(done.shipment?.proof);
    const after = await shipping.riderEarnings(r1.id);
    assert.equal(after.balance, before + offer.fee);
    await page(`/rider/deliveries/${offer.id}`, "Parcel at drop-off");
    await page("/rider/earnings", "Earnings");
    console.log(`✓ proof of delivery → order DELIVERED, rider credited ₱${offer.fee / 100}`);

    const credit = await db.ledgerEntry.create({ data: { riderId: r1.id, type: "ADJUSTMENT", amount: 100_000, note: "smoke credit" } });
    cleanup.push(() => db.ledgerEntry.delete({ where: { id: credit.id } }));
    if (await db.payout.count({ where: { riderId: r1.id, status: { in: ["REQUESTED", "APPROVED"] } } })) console.log("· payout skipped (open payout exists)");
    else {
      const p = await rider.requestRiderPayout(r1.id, { amount: 50_000, method: "GCASH", accountName: "Ramon Aquino", accountNumber: "09180000001" });
      cleanup.unshift(() => db.ledgerEntry.deleteMany({ where: { payoutId: p.id } }).then(() => db.payout.delete({ where: { id: p.id } })));
      await assert.rejects(rider.requestRiderPayout(r1.id, { amount: 50_000, method: "GCASH", accountName: "Ramon Aquino", accountNumber: "09180000001" }), /in progress/);
      console.log("✓ rider payout request (second blocked)");
    }
  } finally {
    for (const c of cleanup) await c().catch((e) => console.error("cleanup:", e.message));
  }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
