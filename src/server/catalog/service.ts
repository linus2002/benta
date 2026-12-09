import "server-only";
import { db } from "@/server/db";
import { flashPrice } from "@/server/promotions/pricing";
import type { Prisma } from "@/generated/prisma/client";

// ── Shared DTOs ────────────────────────────────────────────────────

export const productCardSelect = {
  id: true,
  slug: true,
  name: true,
  basePrice: true,
  compareAtPrice: true,
  rating: true,
  ratingCount: true,
  soldCount: true,
  createdAt: true,
  images: { select: { url: true }, orderBy: { sortOrder: "asc" }, take: 1 },
  store: { select: { name: true, slug: true, city: true, province: true, isOfficial: true } },
  variants: { select: { stock: true }, where: { isActive: true } },
} satisfies Prisma.ProductSelect;

type CardRow = Prisma.ProductGetPayload<{ select: typeof productCardSelect }>;

export type ProductCard = {
  id: string;
  slug: string;
  name: string;
  image: string | null;
  price: number;
  compareAtPrice: number | null;
  flash: { price: number; endsAt: Date } | null;
  rating: number;
  ratingCount: number;
  soldCount: number;
  storeName: string;
  storeSlug: string;
  location: string | null;
  isOfficial: boolean;
  inStock: boolean;
};

export type FlashInfo = { discountBps: number; endsAt: Date; promotionId: string };

/** Active flash-sale discounts keyed by productId. */
export async function getActiveFlash(productIds: string[]): Promise<Map<string, FlashInfo>> {
  if (productIds.length === 0) return new Map();
  const now = new Date();
  const items = await db.promotionItem.findMany({
    where: {
      productId: { in: productIds },
      promotion: { type: "FLASH_SALE", isActive: true, startsAt: { lte: now }, endsAt: { gt: now }, discountBps: { not: null } },
    },
    select: { productId: true, stockLimit: true, soldCount: true, promotion: { select: { id: true, discountBps: true, endsAt: true } } },
  });
  const map = new Map<string, FlashInfo>();
  for (const it of items) {
    if (it.stockLimit != null && it.soldCount >= it.stockLimit) continue;
    const prev = map.get(it.productId);
    const d = it.promotion.discountBps!;
    if (!prev || d > prev.discountBps) map.set(it.productId, { discountBps: d, endsAt: it.promotion.endsAt, promotionId: it.promotion.id });
  }
  return map;
}

export async function toCards(rows: CardRow[]): Promise<ProductCard[]> {
  const flash = await getActiveFlash(rows.map((r) => r.id));
  return rows.map((r) => {
    const f = flash.get(r.id);
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      image: r.images[0]?.url ?? null,
      price: r.basePrice,
      compareAtPrice: r.compareAtPrice,
      flash: f ? { price: flashPrice(r.basePrice, f.discountBps), endsAt: f.endsAt } : null,
      rating: r.rating,
      ratingCount: r.ratingCount,
      soldCount: r.soldCount,
      storeName: r.store.name,
      storeSlug: r.store.slug,
      location: r.store.city ? `${r.store.city}${r.store.province ? ", " + r.store.province : ""}` : null,
      isOfficial: r.store.isOfficial,
      inStock: r.variants.some((v) => v.stock > 0),
    };
  });
}

/** Only ACTIVE products from ACTIVE, open stores are publicly visible. */
export const publicProductWhere = {
  status: "ACTIVE",
  store: { status: "ACTIVE" },
} satisfies Prisma.ProductWhereInput;

// ── Search / listing ───────────────────────────────────────────────

export type SearchParams = {
  q?: string;
  category?: string; // slug (includes descendants)
  brand?: string[]; // slugs
  minPrice?: number; // centavos
  maxPrice?: number;
  rating?: number;
  location?: string; // province
  store?: string; // slug
  condition?: string;
  sort?: "relevance" | "price_asc" | "price_desc" | "popular" | "newest" | "rating";
  page?: number;
  perPage?: number;
};

export async function categoryAndDescendantIds(slug: string): Promise<string[] | null> {
  const all = await db.category.findMany({ select: { id: true, slug: true, parentId: true } });
  const root = all.find((c) => c.slug === slug);
  if (!root) return null;
  const ids = [root.id];
  for (let i = 0; i < ids.length; i++) for (const c of all) if (c.parentId === ids[i]) ids.push(c.id);
  return ids;
}

export async function searchProducts(p: SearchParams) {
  const perPage = Math.min(60, p.perPage ?? 24);
  const page = Math.max(1, p.page ?? 1);
  const and: Prisma.ProductWhereInput[] = [publicProductWhere];

  const q = p.q?.trim();
  if (q) {
    const terms = q.split(/\s+/).filter(Boolean).slice(0, 6);
    for (const t of terms) {
      and.push({
        OR: [
          { name: { contains: t, mode: "insensitive" } },
          { tags: { has: t.toLowerCase() } },
          { brand: { name: { contains: t, mode: "insensitive" } } },
          { category: { name: { contains: t, mode: "insensitive" } } },
          { description: { contains: t, mode: "insensitive" } },
        ],
      });
    }
  }
  if (p.category) {
    const ids = await categoryAndDescendantIds(p.category);
    if (ids) and.push({ categoryId: { in: ids } });
  }
  if (p.brand?.length) and.push({ brand: { slug: { in: p.brand } } });
  if (p.minPrice != null) and.push({ basePrice: { gte: p.minPrice } });
  if (p.maxPrice != null) and.push({ basePrice: { lte: p.maxPrice } });
  if (p.rating) and.push({ rating: { gte: p.rating } });
  if (p.location) and.push({ store: { province: { equals: p.location, mode: "insensitive" } } });
  if (p.store) and.push({ store: { slug: p.store } });
  if (p.condition) and.push({ condition: p.condition as Prisma.ProductWhereInput["condition"] });

  const where: Prisma.ProductWhereInput = { AND: and };
  const orderBy: Prisma.ProductOrderByWithRelationInput[] =
    p.sort === "price_asc" ? [{ basePrice: "asc" }]
    : p.sort === "price_desc" ? [{ basePrice: "desc" }]
    : p.sort === "newest" ? [{ publishedAt: "desc" }]
    : p.sort === "rating" ? [{ rating: "desc" }, { ratingCount: "desc" }]
    : p.sort === "popular" ? [{ soldCount: "desc" }]
    : q ? [{ soldCount: "desc" }, { rating: "desc" }] // relevance proxy
    : [{ soldCount: "desc" }];

  const [rows, total] = await Promise.all([
    db.product.findMany({ where, orderBy, take: perPage, skip: (page - 1) * perPage, select: productCardSelect }),
    db.product.count({ where }),
  ]);

  // Name matches first when searching (cheap relevance boost within the page).
  if (q && (!p.sort || p.sort === "relevance")) {
    const ql = q.toLowerCase();
    rows.sort((a, b) => Number(b.name.toLowerCase().includes(ql)) - Number(a.name.toLowerCase().includes(ql)));
  }
  return { items: await toCards(rows), total, page, pages: Math.max(1, Math.ceil(total / perPage)), perPage };
}

/** Facets for the filter sidebar, scoped to the query/category. */
export async function searchFacets(p: Pick<SearchParams, "q" | "category">) {
  const and: Prisma.ProductWhereInput[] = [publicProductWhere];
  if (p.q) and.push({ OR: [{ name: { contains: p.q, mode: "insensitive" } }, { tags: { has: p.q.toLowerCase() } }] });
  if (p.category) {
    const ids = await categoryAndDescendantIds(p.category);
    if (ids) and.push({ categoryId: { in: ids } });
  }
  const where = { AND: and };
  const [brands, provinces] = await Promise.all([
    db.brand.findMany({ where: { products: { some: where } }, select: { slug: true, name: true }, orderBy: { name: "asc" }, take: 30 }),
    db.store.findMany({ where: { products: { some: where }, province: { not: null } }, select: { province: true }, distinct: ["province"], take: 30 }),
  ]);
  return { brands, provinces: provinces.map((p) => p.province!).sort() };
}

export async function searchSuggestions(q: string) {
  const term = q.trim();
  if (term.length < 2) return { products: [], categories: [], stores: [] };
  const [products, categories, stores] = await Promise.all([
    db.product.findMany({ where: { ...publicProductWhere, name: { contains: term, mode: "insensitive" } }, select: { id: true, name: true, slug: true }, orderBy: { soldCount: "desc" }, take: 6 }),
    db.category.findMany({ where: { isActive: true, name: { contains: term, mode: "insensitive" } }, select: { name: true, slug: true }, take: 3 }),
    db.store.findMany({ where: { status: "ACTIVE", name: { contains: term, mode: "insensitive" } }, select: { name: true, slug: true, logoUrl: true }, take: 3 }),
  ]);
  return { products, categories, stores };
}

// ── Product detail ─────────────────────────────────────────────────

export async function getProductBySlug(slug: string) {
  const product = await db.product.findFirst({
    where: { slug, ...publicProductWhere },
    include: {
      images: { orderBy: { sortOrder: "asc" } },
      variants: { where: { isActive: true }, orderBy: { price: "asc" } },
      options: { orderBy: { sortOrder: "asc" } },
      specs: { orderBy: { sortOrder: "asc" } },
      brand: true,
      category: { include: { parent: { include: { parent: true } } } },
      authenticity: { select: { status: true } },
      store: {
        select: {
          id: true, slug: true, name: true, logoUrl: true, rating: true, ratingCount: true, followerCount: true,
          city: true, province: true, isOfficial: true, responseRate: true, createdAt: true, ownerId: true,
          _count: { select: { products: { where: { status: "ACTIVE" } } } },
        },
      },
    },
  });
  if (!product) return null;
  const flash = (await getActiveFlash([product.id])).get(product.id) ?? null;
  return { ...product, flash };
}

export async function recordProductView(productId: string, userId: string | null) {
  await db.product.update({ where: { id: productId }, data: { viewCount: { increment: 1 } } });
  if (userId) {
    await db.recentlyViewed.upsert({
      where: { userId_productId: { userId, productId } },
      create: { userId, productId },
      update: { viewedAt: new Date() },
    });
  }
}

export async function relatedProducts(productId: string, categoryId: string, take = 12) {
  const rows = await db.product.findMany({
    where: { ...publicProductWhere, categoryId, id: { not: productId } },
    orderBy: [{ soldCount: "desc" }],
    take,
    select: productCardSelect,
  });
  return toCards(rows);
}

export async function moreFromStore(storeId: string, excludeId: string, take = 6) {
  const rows = await db.product.findMany({
    where: { ...publicProductWhere, storeId, id: { not: excludeId } },
    orderBy: { soldCount: "desc" },
    take,
    select: productCardSelect,
  });
  return toCards(rows);
}

// ── Homepage sections ──────────────────────────────────────────────

export async function getCategoriesTree() {
  const cats = await db.category.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const roots = cats.filter((c) => !c.parentId);
  return roots.map((r) => ({ ...r, children: cats.filter((c) => c.parentId === r.id) }));
}

export async function getFlashDeals(take = 12) {
  const now = new Date();
  const promo = await db.promotion.findFirst({
    where: { type: "FLASH_SALE", isActive: true, startsAt: { lte: now }, endsAt: { gt: now }, storeId: null },
    orderBy: { endsAt: "asc" },
    include: { items: { take, include: { product: { select: productCardSelect } } } },
  });
  if (!promo) return null;
  const visible = promo.items.filter((i) => i.product);
  const cards = await toCards(visible.map((i) => i.product));
  return {
    id: promo.id,
    name: promo.name,
    endsAt: promo.endsAt,
    items: cards.map((c) => {
      const it = visible.find((i) => i.productId === c.id)!;
      return { ...c, stockLimit: it.stockLimit, flashSold: it.soldCount };
    }),
  };
}

export async function getProductSection(kind: "trending" | "bestsellers" | "new" | "toprated", take = 12) {
  const orderBy: Prisma.ProductOrderByWithRelationInput[] =
    kind === "trending" ? [{ viewCount: "desc" }]
    : kind === "bestsellers" ? [{ soldCount: "desc" }]
    : kind === "toprated" ? [{ rating: "desc" }, { ratingCount: "desc" }]
    : [{ publishedAt: "desc" }];
  const where: Prisma.ProductWhereInput =
    kind === "trending" ? { ...publicProductWhere, updatedAt: { gte: new Date(Date.now() - 30 * 86400_000) } } : publicProductWhere;
  const rows = await db.product.findMany({ where, orderBy, take, select: productCardSelect });
  if (rows.length < 4 && kind === "trending") return getProductSection("bestsellers", take);
  return toCards(rows);
}

/** Personalised: categories from recent views + follows; falls back to top rated. */
export async function getRecommendations(userId: string | null, take = 18) {
  if (userId) {
    const recent = await db.recentlyViewed.findMany({
      where: { userId },
      orderBy: { viewedAt: "desc" },
      take: 20,
      select: { productId: true, product: { select: { categoryId: true } } },
    });
    const follows = await db.storeFollower.findMany({ where: { userId }, select: { storeId: true }, take: 20 });
    const categoryIds = [...new Set(recent.map((r) => r.product.categoryId))];
    if (categoryIds.length || follows.length) {
      const rows = await db.product.findMany({
        where: {
          ...publicProductWhere,
          id: { notIn: recent.map((r) => r.productId) },
          OR: [
            ...(categoryIds.length ? [{ categoryId: { in: categoryIds } }] : []),
            ...(follows.length ? [{ storeId: { in: follows.map((f) => f.storeId) } }] : []),
          ],
        },
        orderBy: [{ rating: "desc" }, { soldCount: "desc" }],
        take,
        select: productCardSelect,
      });
      if (rows.length >= 6) return toCards(rows);
    }
  }
  return getProductSection("toprated", take);
}

export async function getRecentlyViewed(userId: string, take = 12) {
  const rv = await db.recentlyViewed.findMany({
    where: { userId, product: publicProductWhere },
    orderBy: { viewedAt: "desc" },
    take,
    select: { product: { select: productCardSelect } },
  });
  return toCards(rv.map((r) => r.product));
}

export async function getFeaturedStores(take = 8) {
  return db.store.findMany({
    where: { status: "ACTIVE" },
    orderBy: [{ isOfficial: "desc" }, { rating: "desc" }, { followerCount: "desc" }],
    take,
    select: {
      id: true, slug: true, name: true, logoUrl: true, coverUrl: true, rating: true, followerCount: true, isOfficial: true, city: true,
      products: { where: { status: "ACTIVE" }, orderBy: { soldCount: "desc" }, take: 3, select: { slug: true, images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } } },
    },
  });
}

export async function getBanners(placement = "HOME_HERO") {
  const now = new Date();
  return db.banner.findMany({
    where: {
      placement,
      isActive: true,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
    },
    orderBy: { sortOrder: "asc" },
  });
}

// ── Compare ────────────────────────────────────────────────────────

export async function getProductsForCompare(ids: string[]) {
  const rows = await db.product.findMany({
    where: { id: { in: ids.slice(0, 4) }, ...publicProductWhere },
    include: {
      images: { take: 1, orderBy: { sortOrder: "asc" } },
      specs: { orderBy: { sortOrder: "asc" } },
      variants: { where: { isActive: true }, select: { price: true, stock: true } },
      brand: { select: { name: true } },
      authenticity: { select: { status: true } },
      store: { select: { name: true, slug: true, rating: true, ratingCount: true, city: true, province: true, isOfficial: true } },
    },
  });
  const flash = await getActiveFlash(rows.map((r) => r.id));
  return ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean).map((r) => ({ ...r!, flash: flash.get(r!.id) ?? null }));
}
