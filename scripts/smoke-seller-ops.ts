/**
 * Seller operations smoke test: livestream lifecycle, payout request, staff add/remove.
 * Uses seller1's store and buyer1; everything it creates is removed at the end.
 *   SELLER_COOKIE="plk_session=…" npx tsx --conditions=react-server scripts/smoke-seller-ops.ts
 * With SELLER_COOKIE set (dev server on :3100), it also renders the live control room.
 */
import "dotenv/config";
import assert from "node:assert/strict";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("disabled in production");
  const { db } = await import("@/server/db");
  const live = await import("@/server/live/service");
  const st = await import("@/server/seller/store");
  const owner = await db.user.findUniqueOrThrow({ where: { email: "seller1@palengke.test" } });
  const buyer = await db.user.findUniqueOrThrow({ where: { email: "buyer1@palengke.test" } });
  const store = await db.store.findFirstOrThrow({ where: { ownerId: owner.id } });
  const products = await db.product.findMany({ where: { storeId: store.id, status: "ACTIVE" }, take: 2, select: { id: true } });
  assert.ok(products.length, "seller1 needs an active product");
  const tag = Date.now().toString(36).toUpperCase();
  const cleanup: (() => Promise<unknown>)[] = [];

  try {
    // ── Live ──
    const l = await live.scheduleLivestream(store.id, { title: `Smoke live ${tag}`, scheduledAt: new Date(Date.now() + 3600_000), productIds: products.map((p) => p.id) });
    cleanup.push(() => db.livestream.delete({ where: { id: l.id } }));
    assert.equal(l.status, "SCHEDULED");
    await assert.rejects(live.postLiveComment(buyer.id, l.id, "hi"), /isn't live/);
    await live.startLivestream(store.id, l.id);
    await live.postLiveComment(buyer.id, l.id, "Magkano po?");
    await live.pinLiveProduct(store.id, l.id, products[0].id);
    await live.createLiveVoucher(store.id, l.id, { code: `LIVE${tag}`, title: "Smoke ₱50 off", value: 5000, minSpend: 0, usageLimit: 5 });
    const v = await db.voucher.findUniqueOrThrow({ where: { code: `LIVE${tag}` } });
    cleanup.unshift(() => db.voucher.delete({ where: { id: v.id } }));
    assert.equal(await live.claimLiveVoucher(buyer.id, v.id), v.code);
    const room = (await live.getLivestream(l.id))!;
    assert.equal(room.status, "LIVE");
    assert.equal(room.pinnedProductId, products[0].id);
    assert.equal(room.comments.length, 1);
    console.log("✓ live: schedule → start → comment → pin → voucher drop → claim");

    if (process.env.SELLER_COOKIE) {
      const res = await fetch(`http://localhost:3100/seller/live/${l.id}`, { headers: { cookie: process.env.SELLER_COOKIE } });
      const html = await res.text();
      assert.equal(res.status, 200);
      assert.ok(html.includes("Magkano po?"), "control room shows the comment");
      console.log("✓ live control room renders (200, comment visible)");
    }

    await live.endLivestream(store.id, l.id);
    assert.equal((await db.voucher.findUniqueOrThrow({ where: { id: v.id } })).isActive, false);
    await assert.rejects(live.claimLiveVoucher(buyer.id, v.id), /not found/i);
    console.log("✓ live: end deactivates live vouchers");

    // ── Payout ──
    const bal = await st.storeBalance(store.id);
    // Seed a temporary credit so the request works regardless of the demo balance.
    const credit = await db.ledgerEntry.create({ data: { storeId: store.id, type: "ADJUSTMENT", amount: 100_000, note: `smoke ${tag}` } });
    cleanup.push(() => db.ledgerEntry.delete({ where: { id: credit.id } }));
    const open = await db.payout.count({ where: { storeId: store.id, status: { in: ["REQUESTED", "APPROVED"] } } });
    if (open) console.log("· payout skipped (store already has an open payout)");
    else {
      await assert.rejects(st.requestPayout(store.id, owner.id, { amount: bal.available + 100_001, method: "GCASH", accountName: "Smoke", accountNumber: "09170000000" }), /exceeds/i);
      const p = await st.requestPayout(store.id, owner.id, { amount: 50_000, method: "GCASH", accountName: "Smoke Test", accountNumber: "09170000000" });
      cleanup.unshift(() => db.ledgerEntry.deleteMany({ where: { payoutId: p.id } }).then(() => db.payout.delete({ where: { id: p.id } })));
      assert.equal((await st.storeBalance(store.id)).available, bal.available + 100_000 - 50_000);
      await assert.rejects(st.requestPayout(store.id, owner.id, { amount: 50_000, method: "GCASH", accountName: "Smoke", accountNumber: "09170000000" }), /in progress/);
      console.log("✓ payout: over-balance rejected, request debits ledger, second request blocked");
    }

    // ── Staff ──
    const s = await st.addStaff(store.id, owner.id, { email: buyer.email, role: "STAFF", permissions: ["orders"] });
    cleanup.push(() => db.storeStaff.deleteMany({ where: { id: s.id } }));
    await assert.rejects(st.addStaff(store.id, owner.id, { email: owner.email, role: "STAFF", permissions: ["orders"] }), /owner/);
    await st.removeStaff(store.id, owner.id, s.id);
    assert.equal(await db.storeStaff.count({ where: { id: s.id } }), 0);
    console.log("✓ staff: add, owner rejected, remove");
  } finally {
    for (const c of cleanup) await c().catch((e) => console.error("cleanup:", e.message));
  }
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
