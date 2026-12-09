/**
 * Pure pricing helpers (no DB) — unit tested.
 */
import { bps } from "@/lib/money";

export type VoucherLike = {
  id: string;
  code: string;
  scope: "PLATFORM" | "STORE" | "LIVE";
  storeId: string | null;
  discountType: "PERCENT" | "FIXED" | "FREE_SHIPPING";
  value: number;
  maxDiscount: number | null;
  minSpend: number;
  usageLimit: number | null;
  usedCount: number;
  perUserLimit: number;
  startsAt: Date;
  endsAt: Date;
  isActive: boolean;
};

export type VoucherCheck =
  | { ok: true; discount: number; shippingDiscount: number }
  | { ok: false; reason: string };

/**
 * Evaluate a voucher against a subtotal (centavos) and shipping fee.
 * `userUses` = times this user already used it.
 */
export function evaluateVoucher(v: VoucherLike, ctx: { subtotal: number; shipping: number; userUses: number; now?: Date }): VoucherCheck {
  const now = ctx.now ?? new Date();
  if (!v.isActive) return { ok: false, reason: "This voucher is no longer active." };
  if (now < v.startsAt) return { ok: false, reason: "This voucher isn't valid yet." };
  if (now > v.endsAt) return { ok: false, reason: "This voucher has expired." };
  if (v.usageLimit != null && v.usedCount >= v.usageLimit) return { ok: false, reason: "This voucher is fully redeemed." };
  if (ctx.userUses >= v.perUserLimit) return { ok: false, reason: "You've already used this voucher." };
  if (ctx.subtotal < v.minSpend) return { ok: false, reason: `Minimum spend of ₱${(v.minSpend / 100).toLocaleString()} not met.` };

  if (v.discountType === "FREE_SHIPPING") {
    const s = v.maxDiscount != null ? Math.min(ctx.shipping, v.maxDiscount) : ctx.shipping;
    return { ok: true, discount: 0, shippingDiscount: s };
  }
  let d = v.discountType === "PERCENT" ? bps(ctx.subtotal, v.value) : v.value;
  if (v.maxDiscount != null) d = Math.min(d, v.maxDiscount);
  d = Math.min(d, ctx.subtotal);
  return { ok: true, discount: d, shippingDiscount: 0 };
}

/** Allocate a platform-level discount across store orders proportionally (largest remainder). */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0 || total <= 0) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const floors = raw.map(Math.floor);
  let rest = total - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (rest <= 0) break;
    floors[i]++;
    rest--;
  }
  return floors;
}

/** Flash-sale price for a variant: discountBps off, rounded to whole peso. */
export function flashPrice(price: number, discountBps: number) {
  const discounted = price - bps(price, discountBps);
  return Math.max(100, Math.round(discounted / 100) * 100);
}

/** Group-buy price scaled for a variant relative to the product base price. */
export function groupVariantPrice(variantPrice: number, basePrice: number, groupPrice: number) {
  if (basePrice <= 0) return groupPrice;
  return Math.round((variantPrice * groupPrice) / basePrice);
}

/** Loyalty tier discount (bps) for a tier, from program JSON. */
export function tierDiscountBps(tier: string, table: unknown): number {
  if (!table || typeof table !== "object") return 0;
  const v = (table as Record<string, unknown>)[tier];
  return typeof v === "number" ? v : 0;
}

/** Commission from rate precedence: store override → category rule → default. */
export function resolveCommissionBps(opts: { storeBps: number | null; categoryBps: number | null; defaultBps: number }) {
  return opts.storeBps ?? opts.categoryBps ?? opts.defaultBps;
}
