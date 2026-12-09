/** Pure BOGO / bundle discount computation — unit tested. */

export type PromoLine = { productId: string; unitPrice: number; quantity: number };
export type StorePromo = {
  id: string;
  type: "BOGO" | "BUNDLE";
  name: string;
  productIds: string[];
  buyQty?: number | null;
  getQty?: number | null;
  bundleQty?: number | null;
  bundlePrice?: number | null;
};

export type AppliedPromo = { promotionId: string; name: string; discount: number };

export function promoDiscounts(lines: PromoLine[], promos: StorePromo[]): AppliedPromo[] {
  const applied: AppliedPromo[] = [];
  for (const p of promos) {
    const eligible = lines.filter((l) => p.productIds.includes(l.productId));
    if (!eligible.length) continue;

    if (p.type === "BOGO" && p.buyQty && p.getQty) {
      // Per line: for every (buy+get) units, `get` units are free.
      let d = 0;
      for (const l of eligible) {
        const free = Math.floor(l.quantity / (p.buyQty + p.getQty)) * p.getQty;
        d += free * l.unitPrice;
      }
      if (d > 0) applied.push({ promotionId: p.id, name: p.name, discount: d });
    }

    if (p.type === "BUNDLE" && p.bundleQty && p.bundlePrice != null) {
      // Mix & match: units sorted by price desc; each full set of N priciest units costs bundlePrice.
      const units = eligible.flatMap((l) => Array(l.quantity).fill(l.unitPrice) as number[]).sort((a, b) => b - a);
      const sets = Math.floor(units.length / p.bundleQty);
      let d = 0;
      for (let s = 0; s < sets; s++) {
        const setTotal = units.slice(s * p.bundleQty, (s + 1) * p.bundleQty).reduce((a, b) => a + b, 0);
        d += Math.max(0, setTotal - p.bundlePrice);
      }
      if (d > 0) applied.push({ promotionId: p.id, name: p.name, discount: d });
    }
  }
  return applied;
}
