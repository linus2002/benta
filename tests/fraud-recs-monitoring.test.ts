import { describe, expect, it, vi } from "vitest";
import { addressKey, scoreOrderRisk, type OrderSignals } from "@/server/fraud/rules";
import { buildProfile, decay, diversify, scoreCandidate } from "@/server/catalog/recommend-rules";

vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/notifications/service", () => ({ notify: async () => {} }));
const { fingerprint, normalizeMessage, topFrame } = await import("@/server/monitoring/errors");

const base: OrderSignals = {
  paymentMethod: "GCASH", orderTotal: 120_000, discountShare: 0, maxLineQuantity: 1, accountAgeHours: 24 * 90,
  phoneVerified: true, failedDeliveries: 0, recentCheckouts: 0, accountsSharingAddress: 0, accountsSharingIp: 0,
};

describe("order risk", () => {
  it("a normal order from an established buyer is low risk with no reasons", () => {
    expect(scoreOrderRisk(base)).toEqual({ score: 0, level: "LOW", reasons: [] });
  });
  it("a large COD order from a brand-new account sharing an address is high risk", () => {
    const r = scoreOrderRisk({ ...base, paymentMethod: "COD", orderTotal: 1_500_000, accountAgeHours: 2, accountsSharingAddress: 3 });
    expect(r.level).toBe("HIGH");
    expect(r.reasons.map((x) => x.code)).toEqual(["NEW_ACCOUNT", "COD_LARGE", "SHARED_ADDRESS"]);
    expect(r.score).toBe(60);
  });
  it("past failed deliveries are capped", () => {
    const r = scoreOrderRisk({ ...base, failedDeliveries: 5 });
    expect(r.reasons[0]).toMatchObject({ code: "FAILED_DELIVERIES", points: 40 });
    expect(r.level).toBe("MEDIUM");
  });
  it("COD thresholds don't apply to prepaid orders", () => {
    expect(scoreOrderRisk({ ...base, orderTotal: 2_000_000 }).reasons.some((x) => x.code.startsWith("COD"))).toBe(false);
  });
  it("score never exceeds 100", () => {
    const r = scoreOrderRisk({ ...base, paymentMethod: "COD", orderTotal: 5_000_000, accountAgeHours: 1, failedDeliveries: 9, recentCheckouts: 9, accountsSharingAddress: 9, accountsSharingIp: 9, maxLineQuantity: 50, discountShare: 0.9, phoneVerified: false });
    expect(r.score).toBe(100);
  });
  it("address keys ignore case, punctuation and street suffixes", () => {
    expect(addressKey({ line1: "12 Mabini St.", barangay: "Poblacion", city: "Makati" })).toBe(addressKey({ line1: "12 mabini street", barangay: "POBLACION", city: "makati" }));
  });
});

describe("recommendations", () => {
  const now = new Date("2026-12-09T00:00:00Z");
  it("activity fades with a 21-day half-life", () => {
    expect(decay(now, now)).toBe(1);
    expect(decay(new Date(now.getTime() - 21 * 86400_000), now)).toBeCloseTo(0.5);
  });
  it("purchases outweigh views and drive the ranking", () => {
    const p = buildProfile([
      { kind: "view", categoryId: "shoes", at: now },
      { kind: "view", categoryId: "shoes", at: now },
      { kind: "purchase", categoryId: "coffee", brandId: "barako", at: now },
    ], now);
    expect(p.categories.get("coffee")).toBe(3);
    expect(p.categories.get("shoes")).toBe(2);
    const coffee = scoreCandidate({ id: "a", categoryId: "coffee", brandId: "barako", storeId: "s1", rating: 4, soldCount: 10 }, p);
    const shoe = scoreCandidate({ id: "b", categoryId: "shoes", brandId: null, storeId: "s2", rating: 4, soldCount: 10 }, p);
    expect(coffee).toBeGreaterThan(shoe);
  });
  it("limits how many picks come from one store", () => {
    const items = ["a", "a", "a", "a", "b"].map((storeId, i) => ({ id: String(i), storeId }));
    expect(diversify(items, 3).map((i) => i.id)).toEqual(["0", "1", "2", "4"]);
  });
});

describe("error grouping", () => {
  it("normalizes ids, numbers and quoted values", () => {
    expect(normalizeMessage('Order cmabc123def456ghi789jkl0 not found (42 items) for "Juan"')).toBe("Order <id> not found (<n> items) for <str>");
  });
  it("same error at the same place groups together; other places don't", () => {
    const s1 = "Error: x\n    at loadOrder (C:/app/src/server/orders.ts:10:5)\n    at node:internal/x";
    const s2 = "Error: x\n    at loadOrder (C:/app/src/server/orders.ts:12:9)";
    const s3 = "Error: x\n    at payOrder (C:/app/src/server/pay.ts:3:1)";
    expect(topFrame(s1)).toBe("at loadOrder (C:/app/src/server/orders.ts");
    expect(fingerprint("server", "Error", "Order 1 missing", s1)).toBe(fingerprint("server", "Error", "Order 2 missing", s2));
    expect(fingerprint("server", "Error", "Order 1 missing", s1)).not.toBe(fingerprint("server", "Error", "Order 1 missing", s3));
  });
});
