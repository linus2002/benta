import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { db } from "@/server/db";
import { publicProductWhere } from "@/server/catalog/service";
import { siteUrl } from "@/lib/seo";

/** One sitemap holds up to 50,000 URLs; past that, split with generateSitemaps(). */
const MAX_PRODUCTS = 45_000;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Built per request (data changes constantly, and the build shouldn't need the database).
  await connection();
  const base = siteUrl();
  const [products, stores, categories] = await Promise.all([
    db.product.findMany({ where: publicProductWhere, select: { slug: true, updatedAt: true, images: { select: { url: true }, orderBy: { sortOrder: "asc" }, take: 1 } }, orderBy: { soldCount: "desc" }, take: MAX_PRODUCTS }),
    db.store.findMany({ where: { status: "ACTIVE" }, select: { slug: true, updatedAt: true } }),
    db.category.findMany({ where: { isActive: true }, select: { slug: true } }),
  ]);
  const abs = (u: string) => (u.startsWith("http") ? u : base + u);
  return [
    { url: base, changeFrequency: "daily", priority: 1 },
    ...["/categories", "/flash-deals", "/live", "/group-buys", "/feed", "/help"].map((p) => ({ url: base + p, changeFrequency: "daily" as const, priority: 0.6 })),
    ...categories.map((c) => ({ url: `${base}/category/${c.slug}`, changeFrequency: "daily" as const, priority: 0.7 })),
    ...stores.map((s) => ({ url: `${base}/store/${s.slug}`, lastModified: s.updatedAt, changeFrequency: "weekly" as const, priority: 0.6 })),
    ...products.map((p) => ({ url: `${base}/product/${p.slug}`, lastModified: p.updatedAt, changeFrequency: "daily" as const, priority: 0.8, images: p.images.map((i) => abs(i.url)) })),
  ];
}
