import "server-only";
import { db } from "@/server/db";
import { flashPrice } from "@/server/promotions/pricing";
import { cache } from "react";
import { Prisma } from "@/generated/prisma/client";
import { likeEscape, parseQuery } from "@/lib/search-terms";
import { buildProfile, diversify, isEmptyProfile, scoreCandidate, topKeys, type InterestEvent } from "./recommend-rules";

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

// Relevance search. Pass 1 matches the query as typed (+ synonyms, plurals).
// If nothing matches, pass 2 corrects typos against words that exist in the
// catalog ("iphnoe" → "iphone") and reports the correction to the shopper.

type Match = { ids: string[]; score: Map<string, number>; correctedQuery: string | null };

async function rankMatches(groups: string[][], fullQuery: string) {
  const conds: Prisma.Sql[] = [];
  const scores: Prisma.Sql[] = [];
  for (const vars of groups) {
    // Short variants ("tee", "cp") only match whole words; longer ones also match inside words.
    // Terms are letters/digits/hyphens only (see parseQuery), so they are safe in a regex.
    const likes = vars.filter((v) => v.length >= 4).map((v) => `%${likeEscape(v)}%`);
    const words = vars.map((v) => `\\m${v}\\M`);
    const hit = (col: Prisma.Sql) => Prisma.sql`COALESCE(${col} ILIKE ANY(${likes}::text[]) OR ${col} ~* ANY(${words}::text[]), false)`;
    const name = hit(Prisma.sql`p."name"`);
    const tags = Prisma.sql`p."tags" && ${vars}::text[]`;
    const brand = hit(Prisma.sql`b."name"`);
    const cat = hit(Prisma.sql`c."name"`);
    const desc = hit(Prisma.sql`p."description"`);
    conds.push(Prisma.sql`(${name} OR ${tags} OR ${brand} OR ${cat} OR ${desc})`);
    // Whole-word hits rank above substrings ("phone" beats "headphones").
    scores.push(Prisma.sql`(CASE WHEN ${name} THEN 3 WHEN ${tags} THEN 2 WHEN ${brand} OR ${cat} THEN 1.5 ELSE 0.3 END)`);
    scores.push(Prisma.sql`(CASE WHEN p."name" ~* ANY(${words}::text[]) THEN 1.5 ELSE 0 END)`);
  }
  const phrase = `%${likeEscape(fullQuery)}%`;
  return db.$queryRaw<{ id: string; score: number }[]>`
    SELECT p."id",
           (${Prisma.join(scores, " + ")})
           + CASE WHEN p."name" ILIKE ${phrase} THEN 4 ELSE 0 END
           + similarity(p."name", ${fullQuery}) * 2
           + ln(p."soldCount" + 1) * 0.15 + p."rating" * 0.1 AS "score"
      FROM "Product" p
      JOIN "Category" c ON c."id" = p."categoryId"
      LEFT JOIN "Brand" b ON b."id" = p."brandId"
     WHERE p."status" = 'ACTIVE' AND ${Prisma.join(conds, " AND ")}
     ORDER BY "score" DESC
     LIMIT 2000`;
}

/** Closest real catalog word for a misspelled term, or null. */
async function correctTerm(term: string) {
  if (term.length < 3 || /\d/.test(term)) return null;
  const maxEdits = term.length >= 7 ? 2 : 1;
  const rows = await db.$queryRaw<{ w: string }[]>`
    SELECT w FROM (
      SELECT DISTINCT lower(x) AS w FROM "Product" p, regexp_split_to_table(p."name", '[^[:alnum:]]+') AS x WHERE p."status" = 'ACTIVE'
      UNION SELECT lower("name") FROM "Category" WHERE "isActive"
      UNION SELECT lower("name") FROM "Brand"
    ) t
    WHERE length(w) BETWEEN ${term.length - 2} AND ${term.length + 2}
      AND (levenshtein(w, ${term}) <= ${maxEdits}
           OR (${term.length} >= 6 AND levenshtein(w, ${term}) <= 2 AND similarity(w, ${term}) >= 0.3)
           OR similarity(w, ${term}) >= 0.45)
    ORDER BY levenshtein(w, ${term}) ASC, similarity(w, ${term}) DESC, w ASC
    LIMIT 1`;
  const w = rows[0]?.w;
  return w && w !== term ? w : null;
}

/** Cached per request so the result list and the facet sidebar share one lookup. */
export const matchQuery = cache(async (q: string): Promise<Match> => {
  const groups = parseQuery(q);
  if (!groups.length) return { ids: [], score: new Map(), correctedQuery: null };
  const toMatch = (rows: { id: string; score: number }[], correctedQuery: string | null): Match => ({
    ids: rows.map((r) => r.id),
    score: new Map(rows.map((r) => [r.id, Number(r.score)])),
    correctedQuery,
  });

  const exact = await rankMatches(groups, q.toLowerCase());
  if (exact.length) return toMatch(exact, null);

  const terms = groups.map((g) => g[0]);
  const fixed = await Promise.all(terms.map(async (t) => (await correctTerm(t)) ?? t));
  const corrected = fixed.join(" ");
  if (corrected === terms.join(" ")) return toMatch([], null);
  const retry = await rankMatches(parseQuery(corrected), corrected);
  return toMatch(retry, corrected);
});

export async function searchProducts(p: SearchParams) {
  const perPage = Math.min(60, p.perPage ?? 24);
  const page = Math.max(1, p.page ?? 1);
  const and: Prisma.ProductWhereInput[] = [publicProductWhere];

  const q = p.q?.trim();
  const match = q ? await matchQuery(q) : null;
  if (match) and.push({ id: { in: match.ids } });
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
  const correctedQuery = match?.correctedQuery ?? null;

  // Relevance: order the filtered ids by match score, then load just this page.
  if (match && (!p.sort || p.sort === "relevance")) {
    const ok = await db.product.findMany({ where, select: { id: true } });
    const ordered = ok.map((r) => r.id).sort((a, b) => (match.score.get(b) ?? 0) - (match.score.get(a) ?? 0));
    const pageIds = ordered.slice((page - 1) * perPage, page * perPage);
    const rows = await db.product.findMany({ where: { id: { in: pageIds } }, select: productCardSelect });
    const pos = new Map(pageIds.map((id, i) => [id, i]));
    rows.sort((a, b) => pos.get(a.id)! - pos.get(b.id)!);
    const total = ordered.length;
    return { items: await toCards(rows), total, page, pages: Math.max(1, Math.ceil(total / perPage)), perPage, correctedQuery };
  }

  const orderBy: Prisma.ProductOrderByWithRelationInput[] =
    p.sort === "price_asc" ? [{ basePrice: "asc" }]
    : p.sort === "price_desc" ? [{ basePrice: "desc" }]
    : p.sort === "newest" ? [{ publishedAt: "desc" }]
    : p.sort === "rating" ? [{ rating: "desc" }, { ratingCount: "desc" }]
    : [{ soldCount: "desc" }];

  const [rows, total] = await Promise.all([
    db.product.findMany({ where, orderBy, take: perPage, skip: (page - 1) * perPage, select: productCardSelect }),
    db.product.count({ where }),
  ]);
  return { items: await toCards(rows), total, page, pages: Math.max(1, Math.ceil(total / perPage)), perPage, correctedQuery };
}

/** Facets for the filter sidebar, scoped to the query/category. */
export async function searchFacets(p: Pick<SearchParams, "q" | "category">) {
  const and: Prisma.ProductWhereInput[] = [publicProductWhere];
  const q = p.q?.trim();
  if (q) and.push({ id: { in: (await matchQuery(q)).ids } });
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
    // Same ranking as the results page, so suggestions handle synonyms and typos too.
    matchQuery(term).then(async (m) => {
      const ids = m.ids.slice(0, 20);
      const rows = await db.product.findMany({ where: { ...publicProductWhere, id: { in: ids } }, select: { id: true, name: true, slug: true } });
      return rows.sort((a, b) => (m.score.get(b.id) ?? 0) - (m.score.get(a.id) ?? 0)).slice(0, 6);
    }),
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
/** Loads cards for ids, keeping the given order. */
async function cardsInOrder(ids: string[]) {
  if (!ids.length) return [];
  const rows = await db.product.findMany({ where: { ...publicProductWhere, id: { in: ids } }, select: productCardSelect });
  const pos = new Map(ids.map((id, i) => [id, i]));
  return toCards(rows.sort((a, b) => pos.get(a.id)! - pos.get(b.id)!));
}

/** The shopper's interest profile from purchases, wishlist, views, follows and searches. */
async function interestProfile(userId: string) {
  const since = new Date(Date.now() - 180 * 86400_000);
  const pick = { categoryId: true, brandId: true, storeId: true } as const;
  const [bought, saved, viewed, follows, searches, everBought] = await Promise.all([
    db.orderItem.findMany({ where: { order: { buyerId: userId, createdAt: { gt: since }, status: { notIn: ["CANCELLED", "PENDING_PAYMENT"] } } }, select: { productId: true, order: { select: { createdAt: true } }, product: { select: pick } }, take: 100 }),
    db.wishlistItem.findMany({ where: { wishlist: { userId } }, select: { productId: true, createdAt: true, product: { select: pick } }, take: 100 }),
    db.recentlyViewed.findMany({ where: { userId }, orderBy: { viewedAt: "desc" }, select: { productId: true, viewedAt: true, product: { select: pick } }, take: 60 }),
    db.storeFollower.findMany({ where: { userId }, select: { storeId: true, createdAt: true }, take: 30 }),
    db.searchHistory.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { query: true, createdAt: true }, take: 5 }),
    // Everything they've ever bought is excluded, not just recent purchases.
    db.orderItem.findMany({ where: { order: { buyerId: userId, status: { notIn: ["CANCELLED", "PENDING_PAYMENT"] } } }, select: { productId: true }, distinct: ["productId"], take: 1000 }),
  ]);
  // A search counts toward the categories of what it found.
  const searchEvents = await Promise.all(
    searches.map(async (s) => {
      const ids = (await matchQuery(s.query)).ids.slice(0, 5);
      const rows = ids.length ? await db.product.findMany({ where: { id: { in: ids } }, select: pick }) : [];
      return rows.map((r) => ({ kind: "search" as const, ...r, at: s.createdAt }));
    }),
  );
  const events: InterestEvent[] = [
    ...bought.map((b) => ({ kind: "purchase" as const, ...b.product, at: b.order.createdAt })),
    ...saved.map((w) => ({ kind: "wishlist" as const, ...w.product, at: w.createdAt })),
    ...viewed.map((v) => ({ kind: "view" as const, ...v.product, at: v.viewedAt })),
    ...follows.map((f) => ({ kind: "follow" as const, storeId: f.storeId, at: f.createdAt })),
    ...searchEvents.flat(),
  ];
  return { profile: buildProfile(events), purchased: new Set(everBought.map((b) => b.productId)), recentlyViewed: new Set(viewed.slice(0, 10).map((v) => v.productId)) };
}

/**
 * "Recommended for you": products from the shopper's strongest categories, brands and
 * stores, minus things they already bought or just looked at. Falls back to top rated.
 */
export async function getRecommendations(userId: string | null, take = 18) {
  if (!userId) return getProductSection("toprated", take);
  const { profile, purchased, recentlyViewed } = await interestProfile(userId);
  if (!isEmptyProfile(profile)) {
    const exclude = [...purchased, ...recentlyViewed];
    const candidates = await db.product.findMany({
      where: {
        ...publicProductWhere,
        ...(exclude.length ? { id: { notIn: exclude } } : {}),
        OR: [
          { categoryId: { in: topKeys(profile.categories, 6) } },
          { brandId: { in: topKeys(profile.brands, 5) } },
          { storeId: { in: topKeys(profile.stores, 5) } },
        ],
      },
      select: { id: true, categoryId: true, brandId: true, storeId: true, rating: true, soldCount: true },
      take: 400,
    });
    const ranked = diversify(candidates.map((c) => ({ ...c, score: scoreCandidate(c, profile) })).sort((a, b) => b.score - a.score)).slice(0, take);
    if (ranked.length >= 6) return cardsInOrder(ranked.map((r) => r.id));
  }
  // Not enough signal yet: top rated, minus what they already own.
  return (await getProductSection("toprated", Math.min(60, take + purchased.size))).filter((p) => !purchased.has(p.id)).slice(0, take);
}

/**
 * "Customers also bought": products that appear in the same orders as the given ones
 * (excluding cancelled orders), most frequent first.
 */
export async function alsoBought(productIds: string[], take = 12) {
  if (!productIds.length) return [];
  const rows = await db.$queryRaw<{ productId: string; n: number }[]>`
    SELECT oi2."productId", COUNT(DISTINCT oi2."orderId")::int AS n
      FROM "OrderItem" oi1
      JOIN "Order" o ON o."id" = oi1."orderId" AND o."status" NOT IN ('CANCELLED', 'PENDING_PAYMENT')
      JOIN "OrderItem" oi2 ON oi2."orderId" = o."id" AND oi2."productId" <> ALL(${productIds}::text[])
     WHERE oi1."productId" = ANY(${productIds}::text[])
     GROUP BY oi2."productId"
     ORDER BY n DESC
     LIMIT ${take * 2}`;
  // Also bought by the same shoppers (not just in the same order) fills thin data.
  let ids = rows.map((r) => r.productId);
  if (ids.length < take) {
    const viaBuyers = await db.$queryRaw<{ productId: string; n: number }[]>`
      SELECT oi2."productId", COUNT(DISTINCT o2."buyerId")::int AS n
        FROM "OrderItem" oi1
        JOIN "Order" o1 ON o1."id" = oi1."orderId" AND o1."status" NOT IN ('CANCELLED', 'PENDING_PAYMENT')
        JOIN "Order" o2 ON o2."buyerId" = o1."buyerId" AND o2."status" NOT IN ('CANCELLED', 'PENDING_PAYMENT')
        JOIN "OrderItem" oi2 ON oi2."orderId" = o2."id" AND oi2."productId" <> ALL(${productIds}::text[])
       WHERE oi1."productId" = ANY(${productIds}::text[])
       GROUP BY oi2."productId"
       HAVING COUNT(DISTINCT o2."buyerId") >= 2
       ORDER BY n DESC
       LIMIT ${take * 2}`;
    ids = [...new Set([...ids, ...viaBuyers.map((r) => r.productId)])];
  }
  return (await cardsInOrder(ids)).slice(0, take);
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
