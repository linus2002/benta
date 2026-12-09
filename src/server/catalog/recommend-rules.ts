/**
 * Recommendation scoring: pure functions (unit-tested). A shopper's interest
 * profile is a weighted bag of categories, brands and stores built from what
 * they bought, saved, viewed, followed and searched. Stronger signals weigh
 * more, and older activity fades.
 */
export type InterestEvent = {
  kind: "purchase" | "wishlist" | "view" | "follow" | "search";
  categoryId?: string | null;
  brandId?: string | null;
  storeId?: string | null;
  at: Date;
};

export type Profile = { categories: Map<string, number>; brands: Map<string, number>; stores: Map<string, number> };

const WEIGHT: Record<InterestEvent["kind"], number> = { purchase: 3, wishlist: 2.5, follow: 2, search: 1.5, view: 1 };
const HALF_LIFE_DAYS = 21;

export function decay(at: Date, now = new Date()) {
  const days = Math.max(0, (now.getTime() - at.getTime()) / 86400_000);
  return Math.pow(0.5, days / HALF_LIFE_DAYS);
}

export function buildProfile(events: InterestEvent[], now = new Date()): Profile {
  const p: Profile = { categories: new Map(), brands: new Map(), stores: new Map() };
  const bump = (m: Map<string, number>, k: string | null | undefined, w: number) => {
    if (k) m.set(k, (m.get(k) ?? 0) + w);
  };
  for (const e of events) {
    const w = WEIGHT[e.kind] * decay(e.at, now);
    bump(p.categories, e.categoryId, w);
    bump(p.brands, e.brandId, w * 0.6);
    bump(p.stores, e.storeId, w * 0.4);
  }
  return p;
}

export const isEmptyProfile = (p: Profile) => p.categories.size + p.brands.size + p.stores.size === 0;

/** Top-n keys by weight. */
export const topKeys = (m: Map<string, number>, n: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);

export type Candidate = { id: string; categoryId: string; brandId: string | null; storeId: string; rating: number; soldCount: number };

/** Interest match first, then quality/popularity as a tie-breaker. */
export function scoreCandidate(c: Candidate, p: Profile) {
  const maxCat = Math.max(1, ...p.categories.values());
  const maxBrand = Math.max(1, ...p.brands.values());
  const maxStore = Math.max(1, ...p.stores.values());
  return (
    3 * ((p.categories.get(c.categoryId) ?? 0) / maxCat) +
    1.5 * ((c.brandId ? p.brands.get(c.brandId) ?? 0 : 0) / maxBrand) +
    1 * ((p.stores.get(c.storeId) ?? 0) / maxStore) +
    0.15 * Math.log1p(c.soldCount) +
    0.1 * c.rating
  );
}

/** Keeps the list varied: at most `perStore` items from one store. */
export function diversify<T extends { storeId: string }>(items: T[], perStore = 3) {
  const seen = new Map<string, number>();
  return items.filter((i) => {
    const n = seen.get(i.storeId) ?? 0;
    seen.set(i.storeId, n + 1);
    return n < perStore;
  });
}
