/**
 * Seller catalog smoke test: create → edit variants → adjust stock → CSV import → delete.
 * Creates throwaway products in seller1's store and removes them afterwards.
 *   npx tsx --conditions=react-server scripts/smoke-seller.ts
 */
import "dotenv/config";
import assert from "node:assert/strict";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("disabled in production");
  const { db } = await import("@/server/db");
  const p = await import("@/server/seller/products");
  const owner = await db.user.findUniqueOrThrow({ where: { email: "seller1@palengke.test" } });
  const store = await db.store.findFirstOrThrow({ where: { ownerId: owner.id } });
  const cat = await db.category.findFirstOrThrow({ where: { isActive: true } });
  const tag = `SMK${Date.now().toString(36).toUpperCase()}`;
  const base = { description: "A smoke-test product with a long enough description.", categoryId: cat.id, brandName: "Smoke", condition: "NEW" as const, images: ["/img/ph/smoke?w=800"], videoUrl: null, tags: ["smoke"], weightGrams: 300, lowStockThreshold: 2, specs: [{ label: "Material", value: "Cotton" }] };

  const created = await p.saveProduct(store.id, owner.id, { ...base, name: `Smoke Tee ${tag}`, options: [{ name: "Size", values: ["S", "M"] }], variants: [
    { sku: `${tag}-S`, name: "S", options: { Size: "S" }, price: 39900, stock: 5, isActive: true },
    { sku: `${tag}-M`, name: "M", options: { Size: "M" }, price: 34900, stock: 0, isActive: true },
  ] }, { publish: true });
  assert.equal(created.basePrice, 34900);
  assert.ok(["ACTIVE", "PENDING_REVIEW"].includes(created.status));
  console.log(`✓ create (${created.status}, base ₱${created.basePrice / 100})`);

  const full = (await p.getStoreProduct(store.id, created.id))!;
  const s = full.variants.find((v) => v.name === "S")!;
  await p.saveProduct(store.id, owner.id, { ...base, name: `Smoke Tee ${tag}`, options: [{ name: "Size", values: ["S", "L"] }], variants: [
    { id: s.id, sku: s.sku, name: "S", options: { Size: "S" }, price: 29900, stock: 7, isActive: true },
    { sku: `${tag}-L`, name: "L", options: { Size: "L" }, price: 45900, stock: 3, isActive: true },
  ] }, { id: created.id, publish: false });
  const after = (await p.getStoreProduct(store.id, created.id))!;
  assert.deepEqual(after.variants.map((v) => v.sku).sort(), [`${tag}-L`, `${tag}-S`]);
  assert.equal(after.basePrice, 29900);
  assert.equal(after.status, created.status, "editing keeps status");
  console.log("✓ edit variants (M removed, L added, price/stock updated)");

  await assert.rejects(p.saveProduct(store.id, owner.id, { ...base, name: `Dup ${tag}`, options: [], variants: [{ sku: `${tag}-S`, name: "Default", options: {}, price: 100, stock: 1, isActive: true }] }, { publish: false }), /already used/);
  console.log("✓ duplicate SKU rejected");

  const r = await p.adjustStock(store.id, owner.id, s.id, { mode: "add", quantity: 3, reason: "RESTOCK" });
  assert.equal(r.stock, 10);
  await assert.rejects(p.adjustStock(store.id, owner.id, s.id, { mode: "add", quantity: -11, reason: "ADJUSTMENT" }), /below zero/);
  const moves = await db.stockMovement.count({ where: { variantId: s.id } });
  assert.ok(moves >= 2);
  console.log(`✓ stock adjust (${moves} movements logged)`);

  const csv = `name,category,price,stock,sku,variant\nCSV Mug ${tag},${cat.slug},"1,299.50",4,${tag}-C1,Red\nCSV Mug ${tag},${cat.slug},1299.50,2,${tag}-C2,Blue\nBad Row ${tag},nope,10,1,${tag}-X,\n`;
  const imp = await p.importProductsCsv(store.id, owner.id, csv);
  assert.equal(imp.created, 1);
  assert.equal(imp.errors.length, 1);
  const mug = await db.product.findFirstOrThrow({ where: { name: `CSV Mug ${tag}` }, include: { variants: true } });
  assert.equal(mug.status, "DRAFT");
  assert.equal(mug.variants.length, 2);
  assert.equal(mug.basePrice, 129950);
  console.log(`✓ CSV import (1 product / 2 variants, 1 error: ${imp.errors[0].message})`);

  assert.equal(await p.deleteProduct(store.id, owner.id, created.id), "deleted");
  assert.equal(await p.deleteProduct(store.id, owner.id, mug.id), "deleted");
  console.log("✓ delete (cleanup)");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
