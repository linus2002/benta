import { describe, expect, it, vi } from "vitest";

// These modules also hold DB code; stub the DB layer so only the pure parsers are exercised.
vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/catalog/service", () => ({ productCardSelect: {}, publicProductWhere: {}, toCards: async () => [] }));
vi.mock("@/server/audit", () => ({ audit: async () => {} }));
vi.mock("@/server/notifications/service", () => ({ notify: async () => {} }));
vi.mock("@/server/engagement/service", () => ({ afterProductPriceOrStockChange: async () => {} }));

const { parseCsv } = await import("@/server/seller/products");
const { parseBudget, keywords } = await import("@/server/ai/assistant");
const { suspicionScore } = await import("@/server/reviews/service");

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, commas and CRLF", () => {
    expect(parseCsv('name,price\r\n"Mug, ""Large""",1299.50\r\n\r\nPlate,10\n')).toEqual([["name", "price"], ['Mug, "Large"', "1299.50"], ["Plate", "10"]]);
  });
  it("keeps the last row without a trailing newline", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("assistant parsing", () => {
  it("reads budgets in pesos, k-suffix and ranges", () => {
    expect(parseBudget("earbuds under ₱1,500")).toEqual({ max: 150_000, min: undefined });
    expect(parseBudget("below 2k")).toMatchObject({ max: 200_000 });
    expect(parseBudget("between 500 to 1000")).toEqual({ min: 50_000, max: 100_000 });
    expect(parseBudget("over 3000")).toMatchObject({ min: 300_000 });
    expect(parseBudget("a red bag")).toEqual({ min: undefined, max: undefined });
  });
  it("extracts content keywords", () => {
    expect(keywords("I'm looking for cheap wireless earbuds under 500")).toEqual(["wireless", "earbuds"]);
  });
});

describe("review suspicion score", () => {
  const base = { body: "Good quality, fast delivery and well packed.", rating: 5, accountAgeDays: 30, reviewsLast24h: 0, sameTextCount: 0 };
  it("is low for an ordinary review", () => expect(suspicionScore(base)).toBe(0));
  it("flags links, phone numbers and copy-paste", () => {
    expect(suspicionScore({ ...base, body: "Order here: www.cheap.ph" })).toBeGreaterThanOrEqual(0.4);
    expect(suspicionScore({ ...base, body: "text me 09171234567" })).toBeGreaterThanOrEqual(0.4);
    expect(suspicionScore({ ...base, sameTextCount: 3, accountAgeDays: 0, reviewsLast24h: 9 })).toBe(1);
  });
});
