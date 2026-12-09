import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { getSetting } from "@/server/settings";
import { afterProductPriceOrStockChange } from "@/server/engagement/service";
import { slugify } from "@/lib/slug";
import type { Prisma, ProductCondition, ProductStatus } from "@/generated/prisma/client";

/** Seller-side product catalog: CRUD with variants, publishing/approval, CSV import, inventory. */

export type VariantInput = { id?: string; sku: string; barcode?: string | null; name: string; options: Record<string, string>; price: number; compareAtPrice?: number | null; stock: number; isActive: boolean; imageUrl?: string | null };
export type ProductInput = {
  name: string; description: string; categoryId: string; brandName?: string | null; condition: ProductCondition;
  images: string[]; videoUrl?: string | null; tags: string[]; weightGrams: number; lengthCm?: number | null; widthCm?: number | null; heightCm?: number | null;
  warranty?: string | null; lowStockThreshold: number; specs: { label: string; value: string }[]; options: { name: string; values: string[] }[]; variants: VariantInput[];
};

export async function listStoreProducts(storeId: string, opts: { q?: string; status?: string; page?: number }) {
  const take = 20;
  const page = Math.max(1, opts.page ?? 1);
  const where: Prisma.ProductWhereInput = {
    storeId,
    ...(opts.status && opts.status !== "all" ? { status: opts.status.toUpperCase() as ProductStatus } : { status: { not: "ARCHIVED" } }),
    ...(opts.q ? { OR: [{ name: { contains: opts.q, mode: "insensitive" } }, { variants: { some: { sku: { contains: opts.q, mode: "insensitive" } } } }] } : {}),
  };
  const [items, total, counts] = await Promise.all([
    db.product.findMany({
      where, orderBy: { updatedAt: "desc" }, take, skip: (page - 1) * take,
      select: { id: true, slug: true, name: true, status: true, basePrice: true, soldCount: true, rating: true, rejectionReason: true, updatedAt: true, images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } }, variants: { select: { stock: true, isActive: true } }, category: { select: { name: true } } },
    }),
    db.product.count({ where }),
    db.product.groupBy({ by: ["status"], where: { storeId }, _count: true }),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / take)), counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) as Record<string, number> };
}

export async function getStoreProduct(storeId: string, id: string) {
  return db.product.findFirst({
    where: { id, storeId },
    include: { images: { orderBy: { sortOrder: "asc" } }, variants: { orderBy: { createdAt: "asc" } }, options: { orderBy: { sortOrder: "asc" } }, specs: { orderBy: { sortOrder: "asc" } }, brand: true },
  });
}

async function uniqueSlug(name: string, excludeId?: string) {
  const base = slugify(name);
  for (let i = 0; ; i++) {
    const slug = i === 0 ? base : `${base}-${randomBytes(3).toString("hex")}`;
    const hit = await db.product.findUnique({ where: { slug }, select: { id: true } });
    if (!hit || hit.id === excludeId) return slug;
  }
}

async function brandId(name?: string | null) {
  const n = name?.trim();
  if (!n) return null;
  const slug = slugify(n, 40);
  return (await db.brand.upsert({ where: { slug }, create: { slug, name: n }, update: {} })).id;
}

function validate(input: ProductInput) {
  const errors: Record<string, string[]> = {};
  if (!input.images.length) errors.images = ["Add at least one photo"];
  const active = input.variants.filter((v) => v.isActive);
  if (!active.length) errors.variants = ["At least one active variant is required"];
  const skus = input.variants.map((v) => v.sku.trim().toUpperCase());
  if (new Set(skus).size !== skus.length) errors.variants = ["SKUs must be unique"];
  for (const v of input.variants) {
    if (v.price < 100) errors.variants = ["Every variant needs a price of at least ₱1"];
    if (v.compareAtPrice != null && v.compareAtPrice <= v.price) errors.variants = ["“Was” price must be higher than the selling price"];
    if (v.stock < 0) errors.variants = ["Stock can't be negative"];
  }
  if (Object.keys(errors).length) throw new AppError(Object.values(errors)[0][0], "VALIDATION", errors);
}

/** Create or update a product. `publish` submits it (review or live, per platform setting). */
export async function saveProduct(storeId: string, actorId: string, input: ProductInput, opts: { id?: string; publish: boolean }) {
  validate(input);
  const category = await db.category.findFirst({ where: { id: input.categoryId, isActive: true }, select: { id: true } });
  if (!category) throw new AppError("Choose a category.", "VALIDATION", { categoryId: ["Required"] });
  const existing = opts.id ? await db.product.findFirst({ where: { id: opts.id, storeId }, include: { variants: { select: { id: true, stock: true, _count: { select: { orderItems: true } } } } } }) : null;
  if (opts.id && !existing) throw new AppError("Product not found.", "NOT_FOUND");

  const skuClash = await db.productVariant.findFirst({
    where: { sku: { in: input.variants.map((v) => v.sku.trim().toUpperCase()) }, ...(existing ? { productId: { not: existing.id } } : {}) },
    select: { sku: true },
  });
  if (skuClash) throw new AppError(`SKU ${skuClash.sku} is already used by another product.`, "VALIDATION", { variants: [`SKU ${skuClash.sku} already exists`] });

  const requireReview = await getSetting("catalog.requireProductApproval");
  let status: ProductStatus = existing?.status ?? "DRAFT";
  if (opts.publish) status = existing?.status === "ACTIVE" ? "ACTIVE" : requireReview ? "PENDING_REVIEW" : "ACTIVE";
  else if (!existing || existing.status === "REJECTED") status = "DRAFT";

  const active = input.variants.filter((v) => v.isActive);
  const basePrice = Math.min(...active.map((v) => v.price));
  const cheapest = active.find((v) => v.price === basePrice)!;
  const wasOutOfStock = existing ? existing.variants.every((v) => v.stock <= 0) : false;
  const data = {
    name: input.name.trim(), description: input.description.trim(), categoryId: category.id, brandId: await brandId(input.brandName), condition: input.condition,
    videoUrl: input.videoUrl || null, tags: [...new Set(input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 15),
    weightGrams: input.weightGrams, lengthCm: input.lengthCm ?? null, widthCm: input.widthCm ?? null, heightCm: input.heightCm ?? null,
    warranty: input.warranty || null, lowStockThreshold: input.lowStockThreshold, basePrice, compareAtPrice: cheapest.compareAtPrice ?? null, status,
    ...(status === "ACTIVE" && !existing?.status.match(/ACTIVE/) ? { publishedAt: new Date() } : {}),
    ...(status === "PENDING_REVIEW" ? { rejectionReason: null } : {}),
  };

  const product = await db.$transaction(async (tx) => {
    const p = existing
      ? await tx.product.update({ where: { id: existing.id }, data })
      : await tx.product.create({ data: { ...data, storeId, slug: await uniqueSlug(input.name) } });

    await tx.productImage.deleteMany({ where: { productId: p.id } });
    await tx.productImage.createMany({ data: input.images.slice(0, 9).map((url, i) => ({ productId: p.id, url, sortOrder: i })) });
    await tx.productSpec.deleteMany({ where: { productId: p.id } });
    await tx.productSpec.createMany({ data: input.specs.filter((s) => s.label.trim() && s.value.trim()).slice(0, 30).map((s, i) => ({ productId: p.id, label: s.label.trim(), value: s.value.trim(), sortOrder: i })) });
    await tx.productOption.deleteMany({ where: { productId: p.id } });
    await tx.productOption.createMany({ data: input.options.filter((o) => o.name.trim() && o.values.length).slice(0, 3).map((o, i) => ({ productId: p.id, name: o.name.trim(), values: o.values, sortOrder: i })) });

    const keep = new Set<string>();
    for (const v of input.variants) {
      const prev = v.id ? existing?.variants.find((x) => x.id === v.id) : undefined;
      const row = { sku: v.sku.trim().toUpperCase(), barcode: v.barcode || null, name: v.name.trim() || "Default", options: v.options, price: v.price, compareAtPrice: v.compareAtPrice ?? null, stock: v.stock, isActive: v.isActive, imageUrl: v.imageUrl || null };
      if (prev) {
        await tx.productVariant.update({ where: { id: prev.id }, data: row });
        if (v.stock !== prev.stock) await tx.stockMovement.create({ data: { variantId: prev.id, delta: v.stock - prev.stock, reason: "ADJUSTMENT", actorId } });
        keep.add(prev.id);
      } else {
        const created = await tx.productVariant.create({ data: { ...row, productId: p.id } });
        if (v.stock) await tx.stockMovement.create({ data: { variantId: created.id, delta: v.stock, reason: "RESTOCK", actorId } });
        keep.add(created.id);
      }
    }
    // Variants removed in the form: delete if never ordered, otherwise deactivate to keep order history intact.
    for (const v of existing?.variants ?? []) {
      if (keep.has(v.id)) continue;
      if (v._count.orderItems) await tx.productVariant.update({ where: { id: v.id }, data: { isActive: false } });
      else await tx.productVariant.delete({ where: { id: v.id } });
    }
    return p;
  });

  await audit({ actorId, action: existing ? "product.update" : "product.create", entityType: "Product", entityId: product.id, metadata: { status } });
  if (existing) await afterProductPriceOrStockChange(product.id, { wasOutOfStock });
  else await db.priceHistory.create({ data: { productId: product.id, price: product.basePrice } });
  return product;
}

export async function setProductStatus(storeId: string, actorId: string, id: string, to: "ARCHIVED" | "DRAFT" | "PUBLISH") {
  const p = await db.product.findFirst({ where: { id, storeId } });
  if (!p) throw new AppError("Product not found.", "NOT_FOUND");
  let status: ProductStatus;
  if (to === "PUBLISH") {
    if (p.status === "ACTIVE") return p;
    const requireReview = await getSetting("catalog.requireProductApproval");
    // Re-listing an archived product that was already approved doesn't need another review.
    status = !requireReview || (p.status === "ARCHIVED" && p.publishedAt) ? "ACTIVE" : "PENDING_REVIEW";
  } else status = to;
  const updated = await db.product.update({ where: { id }, data: { status, ...(status === "ACTIVE" && !p.publishedAt ? { publishedAt: new Date() } : {}) } });
  await audit({ actorId, action: `product.${to.toLowerCase()}`, entityType: "Product", entityId: id });
  return updated;
}

export async function deleteProduct(storeId: string, actorId: string, id: string) {
  const p = await db.product.findFirst({ where: { id, storeId }, select: { id: true, _count: { select: { orderItems: true } } } });
  if (!p) throw new AppError("Product not found.", "NOT_FOUND");
  if (p._count.orderItems) {
    await db.product.update({ where: { id }, data: { status: "ARCHIVED" } });
    await audit({ actorId, action: "product.archive", entityType: "Product", entityId: id, metadata: { reason: "has orders" } });
    return "archived" as const;
  }
  await db.product.delete({ where: { id } });
  await audit({ actorId, action: "product.delete", entityType: "Product", entityId: id });
  return "deleted" as const;
}

// ── Inventory ──────────────────────────────────────────────────────

export async function listInventory(storeId: string, opts: { q?: string; filter?: "low" | "out" | "all"; page?: number }) {
  const take = 30;
  const page = Math.max(1, opts.page ?? 1);
  const base: Prisma.ProductVariantWhereInput = {
    isActive: true,
    product: { storeId, status: { not: "ARCHIVED" } },
    ...(opts.q ? { OR: [{ sku: { contains: opts.q, mode: "insensitive" } }, { barcode: opts.q }, { product: { name: { contains: opts.q, mode: "insensitive" } } }] } : {}),
  };
  if (opts.filter === "out") base.stock = { lte: 0 };
  if (opts.filter === "low") {
    // stock <= product.lowStockThreshold can't be expressed as a column comparison in Prisma; resolve ids first.
    const rows = await db.$queryRaw<{ id: string }[]>`
      SELECT v."id" FROM "ProductVariant" v JOIN "Product" p ON p."id" = v."productId"
      WHERE p."storeId" = ${storeId} AND v."isActive" AND p."status" <> 'ARCHIVED' AND v."stock" > 0 AND v."stock" <= p."lowStockThreshold"`;
    base.id = { in: rows.map((r) => r.id) };
  }
  const [items, total] = await Promise.all([
    db.productVariant.findMany({ where: base, orderBy: [{ stock: "asc" }, { sku: "asc" }], take, skip: (page - 1) * take, include: { product: { select: { id: true, name: true, lowStockThreshold: true, images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } } } } }),
    db.productVariant.count({ where: base }),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / take)) };
}

/** Set or adjust stock atomically and log the movement. */
export async function adjustStock(storeId: string, actorId: string, variantId: string, input: { mode: "set" | "add"; quantity: number; reason: "RESTOCK" | "ADJUSTMENT" }) {
  return db.$transaction(async (tx) => {
    const v = await tx.productVariant.findFirst({ where: { id: variantId, product: { storeId } }, select: { id: true, stock: true, productId: true } });
    if (!v) throw new AppError("Variant not found.", "NOT_FOUND");
    const next = input.mode === "set" ? input.quantity : v.stock + input.quantity;
    if (next < 0) throw new AppError("Stock can't go below zero.", "VALIDATION");
    // Guard against a concurrent sale between read and write.
    const n = await tx.productVariant.updateMany({ where: { id: v.id, stock: v.stock }, data: { stock: next } });
    if (n.count !== 1) throw new AppError("Stock changed while you were editing — refresh and try again.", "CONFLICT");
    if (next !== v.stock) await tx.stockMovement.create({ data: { variantId: v.id, delta: next - v.stock, reason: input.reason, actorId } });
    return { productId: v.productId, wasOutOfStock: v.stock <= 0, stock: next };
  });
}

// ── CSV bulk import ────────────────────────────────────────────────

export const CSV_COLUMNS = ["name", "description", "category", "price", "compare_at_price", "stock", "sku", "barcode", "variant", "weight_grams", "condition", "brand", "tags", "image_url"] as const;

/** Minimal RFC 4180 parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  return rows;
}

/**
 * Rows sharing the same `name` become variants of one product. Products are created as
 * DRAFT so the seller can review photos/details before publishing.
 */
export async function importProductsCsv(storeId: string, actorId: string, text: string) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ""));
  if (rows.length < 2) throw new AppError("The file has no data rows.", "VALIDATION");
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const missing = ["name", "category", "price", "stock", "sku"].filter((c) => !header.includes(c));
  if (missing.length) throw new AppError(`Missing columns: ${missing.join(", ")}`, "VALIDATION");
  if (rows.length > 501) throw new AppError("Import up to 500 rows at a time.", "VALIDATION");
  const col = (r: string[], name: string) => (r[header.indexOf(name)] ?? "").trim();

  const categories = await db.category.findMany({ where: { isActive: true }, select: { id: true, slug: true, name: true } });
  const errors: { row: number; message: string }[] = [];
  const groups = new Map<string, { rowNo: number; r: string[] }[]>();
  rows.slice(1).forEach((r, i) => {
    const name = col(r, "name");
    if (!name) return errors.push({ row: i + 2, message: "Missing name" });
    const list = groups.get(name.toLowerCase()) ?? [];
    list.push({ rowNo: i + 2, r });
    groups.set(name.toLowerCase(), list);
  });

  let created = 0;
  for (const list of groups.values()) {
    const first = list[0].r;
    const catKey = col(first, "category").toLowerCase();
    const category = categories.find((c) => c.slug === catKey || c.name.toLowerCase() === catKey);
    const peso = (s: string) => (s ? Math.round(parseFloat(s.replace(/[₱,\s]/g, "")) * 100) : NaN);
    try {
      if (!category) throw new Error(`Unknown category "${col(first, "category")}"`);
      const variants: VariantInput[] = list.map(({ r }) => {
        const price = peso(col(r, "price"));
        const compare = col(r, "compare_at_price") ? peso(col(r, "compare_at_price")) : null;
        const stock = parseInt(col(r, "stock") || "0", 10);
        if (!Number.isFinite(price)) throw new Error("Invalid price");
        if (!Number.isInteger(stock)) throw new Error("Invalid stock");
        if (!col(r, "sku")) throw new Error("Missing SKU");
        const vname = col(r, "variant") || "Default";
        return { sku: col(r, "sku"), barcode: col(r, "barcode") || null, name: vname, options: (vname === "Default" ? {} : { Variant: vname }) as Record<string, string>, price, compareAtPrice: Number.isFinite(compare as number) ? compare : null, stock, isActive: true };
      });
      const condition = (col(first, "condition").toUpperCase() || "NEW") as ProductCondition;
      if (!["NEW", "USED_LIKE_NEW", "USED_GOOD", "USED_FAIR"].includes(condition)) throw new Error(`Invalid condition "${condition}"`);
      const images = list.map(({ r }) => col(r, "image_url")).filter((u) => /^https?:\/\/|^\//.test(u));
      const name = col(first, "name");
      await saveProduct(storeId, actorId, {
        name, description: col(first, "description") || name, categoryId: category.id, brandName: col(first, "brand") || null, condition,
        images: images.length ? images : [`/img/ph/${encodeURIComponent(slugify(name))}?w=800`], tags: col(first, "tags").split(/[;|]/), videoUrl: null,
        weightGrams: parseInt(col(first, "weight_grams") || "500", 10) || 500, lowStockThreshold: 5, specs: [],
        options: variants.length > 1 ? [{ name: "Variant", values: variants.map((v) => v.name) }] : [], variants,
      }, { publish: false });
      created++;
    } catch (e) {
      errors.push({ row: list[0].rowNo, message: e instanceof Error ? e.message : "Could not import" });
    }
  }
  return { created, errors };
}

export async function listCategoriesForSelect() {
  const cats = await db.category.findMany({ where: { isActive: true }, select: { id: true, name: true, parentId: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const roots = cats.filter((c) => !c.parentId);
  return roots.flatMap((r) => [{ id: r.id, label: r.name }, ...cats.filter((c) => c.parentId === r.id).map((c) => ({ id: c.id, label: `${r.name} › ${c.name}` }))]);
}
