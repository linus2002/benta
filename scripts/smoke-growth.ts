/**
 * Smoke test for account recovery, phone OTP, COD verified-phone rule, search,
 * SEO endpoints and courier booking/tracking (dev only, local DB + dev server on :3100).
 *   SELLER_COOKIE="plk_session=…" npx tsx --conditions=react-server scripts/smoke-growth.ts
 * Leaves the two delivered demo orders in place (like smoke-checkout); removes temp rows.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";

const BASE = "http://localhost:3100";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("disabled in production");
  const { db } = await import("@/server/db");
  const codes = await import("@/server/auth/codes");
  const cart = await import("@/server/cart/service");
  const checkout = await import("@/server/checkout/service");
  const shipping = await import("@/server/shipping/service");
  const { searchProducts } = await import("@/server/catalog/service");
  const cleanup: (() => Promise<unknown>)[] = [];

  const get = async (path: string, cookie?: string) => {
    const res = await fetch(BASE + path, { headers: cookie ? { cookie } : {}, redirect: "manual" });
    return { status: res.status, body: await res.text() };
  };

  try {
    // ── One-time codes ───────────────────────────────────────────
    const phone = `0999${String(Date.now()).slice(-7)}`;
    cleanup.push(() => db.verificationCode.deleteMany({ where: { target: { in: [phone, "smoke-reset@palengke.test"] } } }));
    const buyer = await db.user.findUniqueOrThrow({ where: { email: "buyer3@palengke.test" } });
    const code = await codes.issueOtp("PHONE_VERIFY", phone, buyer.id);
    assert.match(code, /^\d{6}$/);
    await assert.rejects(codes.issueOtp("PHONE_VERIFY", phone, buyer.id), /wait \d+s/);
    const wrong = code === "000000" ? "111111" : "000000";
    await assert.rejects(codes.verifyOtp("PHONE_VERIFY", phone, wrong), /Incorrect code\. 4 tries left/);
    const rec = await codes.verifyOtp("PHONE_VERIFY", phone, code);
    assert.equal(rec.userId, buyer.id);
    await assert.rejects(codes.verifyOtp("PHONE_VERIFY", phone, code), /expired/);
    console.log("✓ SMS code: 6 digits, resend cooldown, wrong-try counter, single use");

    const token = await codes.issueResetToken("smoke-reset@palengke.test", buyer.id);
    assert.ok(await codes.peekResetToken(token));
    assert.equal(await codes.peekResetToken(token + "x"), null);
    assert.equal((await codes.consumeResetToken(token)).userId, buyer.id);
    await assert.rejects(codes.consumeResetToken(token), /invalid or has expired/);
    const stored = await db.verificationCode.findFirstOrThrow({ where: { target: "smoke-reset@palengke.test" } });
    assert.ok(!stored.codeHash.includes(token), "only a hash is stored");
    console.log("✓ reset link: hashed at rest, single use");

    // ── COD needs a verified phone ───────────────────────────────
    const addr = await db.address.create({ data: { userId: buyer.id, label: "Smoke", recipient: "Smoke Recipient", phone: "09170000003", line1: "5 Osmeña Blvd", barangay: "Kamputhaw", city: "Cebu City", province: "Cebu", region: "Central Visayas", postalCode: "6000", lat: 10.3157, lng: 123.8854 } });
    cleanup.push(() => db.address.delete({ where: { id: addr.id } }));
    const variant = await db.productVariant.findFirstOrThrow({
      where: { stock: { gte: 3 }, isActive: true, product: { status: "ACTIVE", store: { city: "Makati", status: "ACTIVE", isOpen: true } } },
      orderBy: { price: "asc" },
    include: { product: { select: { storeId: true, store: { select: { ownerId: true } } } } },
    });
    const storeId = variant.product.storeId;
    const sellerId = variant.product.store.ownerId;
    const verifiedAt = buyer.phoneVerifiedAt;
    await db.user.update({ where: { id: buyer.id }, data: { phoneVerifiedAt: null } });
    cleanup.push(() => db.user.update({ where: { id: buyer.id }, data: { phoneVerifiedAt: verifiedAt ?? new Date() } }));
    await cart.setAllSelected(buyer.id, false);
    await cart.addToCart(buyer.id, variant.id, 1);
    const input = { addressId: addr.id, paymentMethod: "COD" as const, shipping: { [storeId]: "STANDARD" as const }, storeVouchers: {} };
    const q = await checkout.quoteCheckout(buyer.id, input);
    assert.equal(q.codBlockedReason, "PHONE");
    await assert.rejects(checkout.placeOrder(buyer, { ...input, idempotencyKey: randomUUID() }), /Verify your mobile number/);
    await db.user.update({ where: { id: buyer.id }, data: { phoneVerifiedAt: new Date() } });
    assert.equal((await checkout.quoteCheckout(buyer.id, input)).codBlockedReason, null);
    console.log("✓ COD refused until the mobile number is verified");

    // ── Courier sandbox booking + sync ───────────────────────────
    // Route this order through a third-party courier (in-house riders would be cheapest otherwise).
    await db.courier.update({ where: { code: "INHOUSE" }, data: { isActive: false } });
    cleanup.push(() => db.courier.update({ where: { code: "INHOUSE" }, data: { isActive: true } }));
    const placed = await checkout.placeOrder(buyer, { ...input, idempotencyKey: randomUUID() });
    const order = await db.order.findFirstOrThrow({ where: { checkoutId: placed.checkoutId } });
    assert.notEqual(order.courierCode, "INHOUSE");
    const [res] = await shipping.arrangeShipments(storeId, sellerId, [order.id]);
    assert.ok(res.ok, res.message);
    let sh = await db.shipment.findUniqueOrThrow({ where: { orderId: order.id } });
    assert.ok(sh.autoBooked && sh.trackingNumber.startsWith(`SBX-${order.courierCode}-`));
    console.log(`✓ bulk arrange → ${order.courierCode} sandbox booking ${sh.trackingNumber}`);

    const backdate = (min: number) => db.shipment.update({ where: { id: sh.id }, data: { createdAt: new Date(Date.now() - min * 60_000) } });
    await backdate(3);
    await shipping.syncCourierShipments();
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status, "SHIPPED");
    await backdate(9);
    await shipping.syncCourierShipments();
    sh = await db.shipment.findUniqueOrThrow({ where: { orderId: order.id } });
    assert.equal(sh.status, "DELIVERED");
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status, "DELIVERED");
    const events = await db.shipmentEvent.count({ where: { shipmentId: sh.id } });
    await shipping.syncCourierShipments();
    assert.equal(await db.shipmentEvent.count({ where: { shipmentId: sh.id } }), events, "re-sync adds nothing");
    console.log("✓ courier sync: picked up → order SHIPPED, delivered → order DELIVERED, repeat is a no-op");

    // ── Signed courier webhook (manual tracking number) ──────────
    await cart.addToCart(buyer.id, variant.id, 1);
    const placed2 = await checkout.placeOrder(buyer, { ...input, idempotencyKey: randomUUID() });
    const order2 = await db.order.findFirstOrThrow({ where: { checkoutId: placed2.checkoutId } });
    const tracking = `SMK${Date.now()}`;
    await shipping.arrangeShipment(storeId, sellerId, order2.id, tracking);
    const secret = process.env.COURIER_WEBHOOK_SECRET!;
    const hook = async (payload: object, code = order2.courierCode, sig?: string) => {
      const raw = JSON.stringify(payload);
      const ts = String(Math.floor(Date.now() / 1000));
      const r = await fetch(`${BASE}/api/webhooks/couriers/${code}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-palengke-timestamp": ts, "x-palengke-signature": sig ?? createHmac("sha256", secret).update(`${ts}.${raw}`).digest("hex") },
        body: raw,
      });
      return { status: r.status, json: r.status < 500 ? await r.json().catch(() => null) : null };
    };
    assert.equal((await hook({ trackingNumber: tracking, status: "IN_TRANSIT" }, order2.courierCode, "deadbeef")).status, 401);
    assert.equal((await hook({ trackingNumber: tracking, status: "IN_TRANSIT" }, "LBC" === order2.courierCode ? "JNT" : "LBC")).status, 404);
    assert.deepEqual((await hook({ trackingNumber: tracking, status: "IN_TRANSIT", location: "Mandaue hub" })).json, { ok: true, changed: true });
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order2.id } })).status, "SHIPPED");
    assert.deepEqual((await hook({ trackingNumber: tracking, status: "IN_TRANSIT" })).json, { ok: true, changed: false });
    assert.deepEqual((await hook({ trackingNumber: tracking, status: "PICKED_UP" })).json, { ok: true, changed: false });
    assert.equal((await hook({ trackingNumber: tracking, status: "LOST" })).status, 400);
    assert.deepEqual((await hook({ trackingNumber: tracking, status: "DELIVERED" })).json, { ok: true, changed: true });
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: order2.id } })).status, "DELIVERED");
    console.log("✓ courier webhook: bad signature 401, wrong courier 404, bad status 400, repeats/older ignored, delivered");

    // ── Search ───────────────────────────────────────────────────
    const typo = await searchProducts({ q: "cofee" });
    assert.equal(typo.correctedQuery, "coffee");
    assert.ok(typo.total > 0);
    assert.ok((await searchProducts({ q: "kape" })).items.some((i) => /coffee/i.test(i.name)));
    console.log("✓ search: typo correction + Filipino synonyms");

    // ── Pages ────────────────────────────────────────────────────
    const robots = await get("/robots.txt");
    assert.equal(robots.status, 200);
    assert.ok(robots.body.includes("Disallow: /account") && robots.body.includes("Sitemap:"));
    const sitemap = await get("/sitemap.xml");
    assert.equal(sitemap.status, 200);
    assert.ok(sitemap.body.includes("/product/") && sitemap.body.includes("/store/"));
    const productSlug = (await db.product.findUniqueOrThrow({ where: { id: variant.productId }, select: { slug: true } })).slug;
    const pdp = await get(`/product/${productSlug}`);
    assert.ok(pdp.body.includes('"@type":"Product"') && pdp.body.includes('"priceCurrency":"PHP"'), "product JSON-LD");
    assert.ok(pdp.body.includes(`rel="canonical"`), "canonical link");
    assert.ok((await get("/search?q=cofee")).body.includes("Showing results for"));
    assert.ok((await get("/forgot-password")).body.includes("Send reset link"));
    assert.ok((await get("/reset-password?token=nope")).body.includes("This link has expired"));
    assert.ok((await get("/login")).body.includes("SMS code"));
    const og = await fetch(`${BASE}/opengraph-image`);
    assert.equal(og.headers.get("content-type"), "image/png");
    console.log("✓ pages: robots, sitemap, product JSON-LD + canonical, search notice, forgot/reset/login, share image");

    if (process.env.SELLER_COOKIE) {
      const seller = await db.user.findUniqueOrThrow({ where: { id: sellerId }, select: { email: true } });
      // seller1 runs two stores: switch to the one these orders belong to (as the store switcher does).
      const wb = await get(`/seller/orders/waybills?ids=${order.id},${order2.id}`, `${process.env.SELLER_COOKIE}; plk_store=${storeId}`);
      assert.equal(wb.status, 200);
      if (seller.email === "seller1@palengke.test") {
        assert.ok(wb.body.includes(sh.trackingNumber) && wb.body.includes(tracking), "both labels");
        assert.ok(wb.body.includes("COD: COLLECT") && wb.body.includes("SANDBOX: NOT A REAL SHIPMENT"));
        console.log("✓ waybills page renders both labels (barcodes, COD amount, sandbox marker)");
      }
    }
  } finally {
    for (const fn of cleanup.reverse()) await fn().catch((e) => console.error("cleanup", e));
  }
  console.log("\nAll growth smoke checks passed.");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
