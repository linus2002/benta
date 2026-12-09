import { describe, expect, it } from "vitest";
import { allocate, evaluateVoucher, flashPrice, groupVariantPrice, resolveCommissionBps, tierDiscountBps, type VoucherLike } from "@/server/promotions/pricing";

const now = new Date("2026-06-01T00:00:00Z");
const v = (o: Partial<VoucherLike> = {}): VoucherLike => ({
  id: "v", code: "X", scope: "STORE", storeId: "s", discountType: "PERCENT", value: 1000, maxDiscount: null, minSpend: 0,
  usageLimit: null, usedCount: 0, perUserLimit: 1, startsAt: new Date("2026-01-01"), endsAt: new Date("2026-12-31"), isActive: true, ...o,
});

describe("evaluateVoucher", () => {
  it("applies percent with a cap", () => {
    expect(evaluateVoucher(v(), { subtotal: 100_000, shipping: 0, userUses: 0, now })).toEqual({ ok: true, discount: 10_000, shippingDiscount: 0 });
    expect(evaluateVoucher(v({ maxDiscount: 5_000 }), { subtotal: 100_000, shipping: 0, userUses: 0, now })).toMatchObject({ discount: 5_000 });
  });
  it("never discounts more than the subtotal", () => {
    expect(evaluateVoucher(v({ discountType: "FIXED", value: 50_000 }), { subtotal: 20_000, shipping: 0, userUses: 0, now })).toMatchObject({ discount: 20_000 });
  });
  it("free shipping covers shipping only, capped", () => {
    expect(evaluateVoucher(v({ discountType: "FREE_SHIPPING", maxDiscount: 4_000 }), { subtotal: 10_000, shipping: 9_900, userUses: 0, now })).toEqual({ ok: true, discount: 0, shippingDiscount: 4_000 });
  });
  it.each([
    [{ isActive: false }, /no longer active/],
    [{ startsAt: new Date("2026-07-01") }, /isn't valid yet/],
    [{ endsAt: new Date("2026-05-01") }, /expired/],
    [{ usageLimit: 10, usedCount: 10 }, /fully redeemed/],
    [{ minSpend: 200_000 }, /Minimum spend/],
  ])("rejects %o", (o, re) => {
    const r = evaluateVoucher(v(o), { subtotal: 100_000, shipping: 0, userUses: 0, now });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(re);
  });
  it("enforces the per-user limit", () => {
    expect(evaluateVoucher(v({ perUserLimit: 2 }), { subtotal: 100_000, shipping: 0, userUses: 2, now }).ok).toBe(false);
  });
});

describe("allocate", () => {
  it("splits exactly, largest remainder", () => {
    const parts = allocate(1000, [1, 1, 1]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(parts.sort()).toEqual([333, 333, 334]);
  });
  it("is proportional and handles zero weights", () => {
    expect(allocate(300, [100, 200])).toEqual([100, 200]);
    expect(allocate(500, [0, 0])).toEqual([0, 0]);
  });
});

describe("price helpers", () => {
  it("flash price rounds to whole pesos with a ₱1 floor", () => {
    expect(flashPrice(129_950, 2000)).toBe(104_000);
    expect(flashPrice(100, 9000)).toBe(100);
  });
  it("group price scales per variant", () => {
    expect(groupVariantPrice(20_000, 10_000, 8_000)).toBe(16_000);
    expect(groupVariantPrice(20_000, 0, 8_000)).toBe(8_000);
  });
  it("commission precedence: store → category → default", () => {
    expect(resolveCommissionBps({ storeBps: 300, categoryBps: 800, defaultBps: 500 })).toBe(300);
    expect(resolveCommissionBps({ storeBps: null, categoryBps: 800, defaultBps: 500 })).toBe(800);
    expect(resolveCommissionBps({ storeBps: null, categoryBps: null, defaultBps: 500 })).toBe(500);
    expect(resolveCommissionBps({ storeBps: 0, categoryBps: 800, defaultBps: 500 })).toBe(0);
  });
  it("tier discount reads only numbers", () => {
    expect(tierDiscountBps("GOLD", { GOLD: 300 })).toBe(300);
    expect(tierDiscountBps("GOLD", { GOLD: "300" })).toBe(0);
    expect(tierDiscountBps("GOLD", null)).toBe(0);
  });
});
