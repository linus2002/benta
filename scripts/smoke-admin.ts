/**
 * Admin write-path smoke test (dev only). Exercises seller verification, product moderation,
 * rider approval, payouts (incl. reject → re-credit), refunds, disputes, reports, settings and roles.
 * Everything it creates is temporary and removed at the end (audit rows are kept, by design).
 *   npx tsx --conditions=react-server scripts/smoke-admin.ts
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("disabled in production");
  const { db } = await import("@/server/db");
  const people = await import("@/server/admin/people");
  const ops = await import("@/server/admin/ops");
  const platform = await import("@/server/admin/platform");
  const { getSetting } = await import("@/server/settings");
  const cart = await import("@/server/cart/service");
  const { placeOrder } = await import("@/server/checkout/service");
  const shipping = await import("@/server/shipping/service");

  const admin = await db.user.findUniqueOrThrow({ where: { email: "admin@palengke.test" } });
  const seller = await db.user.findUniqueOrThrow({ where: { email: "seller1@palengke.test" } });
  const buyer = await db.user.findUniqueOrThrow({ where: { email: "buyer2@palengke.test" } });
  const tag = Date.now().toString(36);
  const cleanup: (() => Promise<unknown>)[] = [];
  const run = async () => {
    // ── Store verification ──
    const applicant = await db.user.create({ data: { email: `smoke-${tag}@palengke.test`, name: "Smoke Applicant", passwordHash: "x", isDemo: true } });
    cleanup.push(() => db.user.delete({ where: { id: applicant.id } }));
    const store = await db.store.create({ data: { ownerId: applicant.id, slug: `smoke-${tag}`, name: `Smoke Store ${tag}`, isDemo: true } });
    cleanup.unshift(() => db.store.delete({ where: { id: store.id } }));
    await assert.rejects(people.reviewStore(admin.id, store.id, "reject", ""), /reason/);
    await people.reviewStore(admin.id, store.id, "approve", "");
    const s1 = await db.store.findUniqueOrThrow({ where: { id: store.id } });
    assert.equal(s1.status, "ACTIVE"); assert.ok(s1.verifiedAt);
    assert.ok((await db.user.findUniqueOrThrow({ where: { id: applicant.id } })).roles.includes("SELLER"));
    await people.reviewStore(admin.id, store.id, "suspend", "Counterfeit items reported");
    await assert.rejects(people.reviewStore(admin.id, store.id, "approve", ""), /Can't approve/);
    await people.reviewStore(admin.id, store.id, "reinstate", "");
    console.log("✓ store: approve (grants SELLER) → suspend → reinstate; invalid transitions rejected");

    // ── Product moderation ──
    const p = await db.product.findFirstOrThrow({ where: { status: "ACTIVE", store: { ownerId: seller.id } } });
    await ops.reviewProduct(admin.id, p.id, "takedown", "Counterfeit reported (smoke)");
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: p.id } })).status, "REJECTED");
    await ops.reviewProduct(admin.id, p.id, "approve", "");
    const back = await db.product.findUniqueOrThrow({ where: { id: p.id } });
    assert.equal(back.status, "ACTIVE"); assert.equal(back.rejectionReason, null);
    console.log("✓ product: take down → re-approve");

    // ── Rider approval ──
    await db.riderProfile.create({ data: { userId: applicant.id, serviceArea: "Makati", plateNumber: "SMK 1" } });
    await people.reviewRider(admin.id, applicant.id, "approve", "");
    assert.ok((await db.user.findUniqueOrThrow({ where: { id: applicant.id } })).roles.includes("RIDER"));
    await people.reviewRider(admin.id, applicant.id, "suspend", "Smoke suspension");
    const rp = await db.riderProfile.findUniqueOrThrow({ where: { userId: applicant.id } });
    assert.equal(rp.isApproved, false);
    assert.ok(!(await db.user.findUniqueOrThrow({ where: { id: applicant.id } })).roles.includes("RIDER"));
    cleanup.unshift(() => db.riderProfile.deleteMany({ where: { userId: applicant.id } }));
    console.log("✓ rider: approve (grants RIDER) → suspend (revokes)");

    // ── Payouts ──
    const credit = await db.ledgerEntry.create({ data: { storeId: store.id, type: "ADJUSTMENT", amount: 200_000, note: "smoke" } });
    cleanup.unshift(() => db.ledgerEntry.deleteMany({ where: { storeId: store.id } }).then(() => db.payout.deleteMany({ where: { storeId: store.id } })));
    void credit;
    const st = await import("@/server/seller/store");
    const po = await st.requestPayout(store.id, applicant.id, { amount: 100_000, method: "GCASH", accountName: "Smoke", accountNumber: "09170000009" });
    await ops.decidePayout(admin.id, po.id, "reject", "Account name doesn't match");
    assert.equal((await st.storeBalance(store.id)).available, 200_000, "reject re-credits");
    const po2 = await st.requestPayout(store.id, applicant.id, { amount: 100_000, method: "GCASH", accountName: "Smoke", accountNumber: "09170000009" });
    await ops.decidePayout(admin.id, po2.id, "approve", "");
    await assert.rejects(ops.decidePayout(admin.id, po2.id, "paid", ""), /reference/);
    await ops.decidePayout(admin.id, po2.id, "paid", "GC-123456");
    await assert.rejects(ops.decidePayout(admin.id, po2.id, "reject", "late reject"), /already paid/);
    assert.equal((await st.storeBalance(store.id)).available, 100_000);
    console.log("✓ payout: reject re-credits; approve → paid with reference; no double handling");

    // ── Order: dispute for buyer with refund, then admin cancel of another ──
    const variant = await db.productVariant.findFirstOrThrow({ where: { stock: { gte: 3 }, isActive: true, product: { status: "ACTIVE", store: { ownerId: seller.id, status: "ACTIVE" } } }, include: { product: { select: { storeId: true } } } });
    const addr = await db.address.findFirstOrThrow({ where: { userId: buyer.id } });
    const order = async () => {
      await cart.setAllSelected(buyer.id, false);
      await cart.addToCart(buyer.id, variant.id, 1);
      const r = await placeOrder(buyer, { addressId: addr.id, paymentMethod: "COD", shipping: {}, storeVouchers: {}, idempotencyKey: randomUUID() });
      return db.order.findFirstOrThrow({ where: { checkoutId: r.checkoutId } });
    };
    const o1 = await order();
    await ops.adminCancelOrder(admin.id, o1.id, "Smoke: suspected fraud");
    assert.equal((await db.order.findUniqueOrThrow({ where: { id: o1.id } })).status, "CANCELLED");
    console.log("✓ admin cancel (unpaid COD → no refund created)");

    const o2 = await order();
    await shipping.arrangeShipment(o2.storeId, seller.id, o2.id, `SMK${tag}`.toUpperCase());
    // Mark delivered via courier update path (non-INHOUSE) or force for INHOUSE.
    await db.$transaction(async (tx) => {
      const { transition } = await import("@/server/orders/core");
      await transition(tx, o2.id, "SHIPPED", "SYSTEM", {});
      await transition(tx, o2.id, "DELIVERED", "SYSTEM", {});
    });
    const { openDispute } = await import("@/server/orders/service");
    const d = await openDispute(buyer.id, o2.id, "Item not as described", "Smoke: wrong color delivered");
    await ops.resolveDispute(admin.id, d.id, { outcome: "review", resolution: "" });
    await assert.rejects(ops.resolveDispute(admin.id, d.id, { outcome: "buyer", resolution: "short" }), /Explain/);
    await ops.resolveDispute(admin.id, d.id, { outcome: "buyer", resolution: "Photos confirm wrong color; partial refund issued.", refundAmount: 5000 });
    const refunds = await db.refund.findMany({ where: { orderId: o2.id } });
    assert.equal(refunds.length, 1); assert.equal(refunds[0].amount, 5000);
    assert.equal((await db.dispute.findUniqueOrThrow({ where: { id: d.id } })).status, "RESOLVED_BUYER");
    console.log(`✓ dispute: under review → resolved for buyer with ₱50 refund (${refunds[0].status.toLowerCase()})`);
    if (refunds[0].status === "PENDING") {
      await ops.markRefundSent(admin.id, refunds[0].id, "GC-REF-1");
      assert.equal((await db.refund.findUniqueOrThrow({ where: { id: refunds[0].id } })).status, "COMPLETED");
      console.log("✓ COD refund marked sent");
    }

    // ── Reports ──
    const rep = await db.report.create({ data: { reporterId: buyer.id, targetType: "STORE", targetId: store.id, reason: "Counterfeit", details: "smoke" } });
    const rep2 = await db.report.create({ data: { reporterId: seller.id, targetType: "STORE", targetId: store.id, reason: "Scam" } });
    cleanup.unshift(() => db.report.deleteMany({ where: { id: { in: [rep.id, rep2.id] } } }));
    const listed = await platform.listReports({});
    assert.ok(listed.items.some((x) => x.id === rep.id && x.target.label.startsWith("Smoke Store")));
    await platform.handleReport(admin.id, rep.id, "suspend", "Confirmed counterfeit listings");
    assert.equal((await db.store.findUniqueOrThrow({ where: { id: store.id } })).status, "SUSPENDED");
    assert.equal((await db.report.findUniqueOrThrow({ where: { id: rep2.id } })).status, "ACTIONED", "duplicate reports closed");
    console.log("✓ report: suspend store; duplicate report auto-closed");

    // ── Settings ──
    const before = await getSetting("orders.returnWindowDays");
    await assert.rejects(platform.updateSettings(admin.id, { "orders.returnWindowDays": 0 }), /1–60/);
    await assert.rejects(platform.updateSettings(admin.id, { "payments.enabledMethods": ["BOGUS"] }), /at least one/);
    await platform.updateSettings(admin.id, { "orders.returnWindowDays": before + 1 });
    assert.equal(await getSetting("orders.returnWindowDays"), before + 1);
    await platform.updateSettings(admin.id, { "orders.returnWindowDays": before });
    console.log("✓ settings: validated update + restore");

    // ── Roles ──
    const role = await people.saveRole(admin.id, { name: `Smoke ${tag}`, permissions: ["orders.manage", "not.a.perm"] });
    assert.deepEqual(role.permissions, ["orders.manage"]);
    await people.setAdminMembership(admin.id, applicant.email, role.id);
    await assert.rejects(people.deleteRole(admin.id, role.id), /members/);
    await people.removeAdmin(admin.id, applicant.id);
    await people.deleteRole(admin.id, role.id);
    await assert.rejects(people.removeAdmin(admin.id, admin.id), /yourself/);
    const superRole = await db.adminRole.findFirstOrThrow({ where: { permissions: { has: "*" } } });
    await assert.rejects(people.saveRole(admin.id, { id: superRole.id, name: superRole.name, permissions: ["orders.manage"] }), /full access/);
    console.log("✓ roles: unknown perms dropped, membership grant/remove, guards on self & super-admin");

    // ── Categories ──
    const cat = await ops.saveCategory(admin.id, { name: `Smoke Cat ${tag}`, sortOrder: 0, isActive: false, requiresAuthenticity: true, commissionBps: 750 });
    cleanup.unshift(() => db.commissionRule.deleteMany({ where: { categoryId: cat.id } }).then(() => db.category.delete({ where: { id: cat.id } })));
    assert.equal((await db.commissionRule.findUniqueOrThrow({ where: { categoryId: cat.id } })).rateBps, 750);
    await assert.rejects(ops.saveCategory(admin.id, { id: cat.id, name: cat.name, parentId: cat.id, sortOrder: 0, isActive: false, requiresAuthenticity: false, commissionBps: null }), /own parent/);
    console.log("✓ category: create with commission rule; self-parent rejected");
  };
  try { await run(); } finally { for (const c of cleanup) await c().catch((e) => console.error("cleanup:", e.message)); }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
