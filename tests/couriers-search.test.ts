import { describe, expect, it } from "vitest";
import { CODE128_PATTERNS, code128Bars, code128Values } from "@/lib/barcode";
import { expandTerm, likeEscape, parseQuery } from "@/lib/search-terms";
import { quoteShipping } from "@/server/shipping/rates";

describe("code 128", () => {
  it("every symbol is 11 modules wide (stop is 13)", () => {
    CODE128_PATTERNS.forEach((p, i) => {
      const sum = [...p].reduce((a, d) => a + Number(d), 0);
      expect(sum).toBe(i === 106 ? 13 : 11);
    });
  });
  it("computes the checksum (PJJ123C: 54 in subset A per the spec example, so 55 with the subset-B start code)", () => {
    // (104 + 48·1 + 42·2 + 42·3 + 17·4 + 18·5 + 19·6 + 35·7) mod 103 = 879 mod 103 = 55
    expect(code128Values("PJJ123C").at(-1)).toBe(55);
  });
  it("draws bars inside the quiet zones", () => {
    const { bars, width } = code128Bars("SBX-JNT-1A2B");
    expect(bars[0][0]).toBe(10);
    const last = bars.at(-1)!;
    expect(last[0] + last[1]).toBe(width - 10);
  });
  it("rejects characters outside printable ASCII", () => {
    expect(() => code128Values("ñ")).toThrow();
  });
});

describe("search terms", () => {
  it("expands Filipino and English synonyms both ways", () => {
    expect(expandTerm("sapatos")).toContain("shoes");
    expect(expandTerm("shoes")).toContain("sapatos");
    expect(expandTerm("kape")).toContain("coffee");
  });
  it("folds simple plurals", () => {
    expect(expandTerm("bags")).toContain("bag");
    expect(expandTerm("mangoes")).toContain("mango");
    expect(expandTerm("glass")).not.toContain("glas");
  });
  it("strips punctuation and caps the term count", () => {
    expect(parseQuery("Phone!!! case??").map((g) => g[0])).toEqual(["phone", "case"]);
    expect(parseQuery("a b c d e f g h")).toHaveLength(6);
  });
  it("escapes LIKE wildcards", () => {
    expect(likeEscape("50%_off\\")).toBe("50\\%\\_off\\\\");
  });
});

describe("same-day couriers", () => {
  const base = { baseFee: 5000, perKgFee: 1000, interIslandSurcharge: 0, etaDaysMin: 2, etaDaysMax: 4 };
  const jnt = { code: "JNT", name: "J&T", ...base };
  const lalamove = { code: "LALAMOVE", name: "Lalamove", ...base, baseFee: 12000, etaDaysMin: 0, etaDaysMax: 0 };
  const dest = { city: "Makati", province: "Metro Manila", region: "NCR" };

  it("offers Lalamove only as same-city same-day, never as standard", () => {
    const q = quoteShipping({ couriers: [jnt, lalamove], weightGrams: 1000, origin: { city: "Makati" }, destination: dest });
    expect(q.find((o) => o.option === "SAME_DAY")?.courierCode).toBe("LALAMOVE");
    expect(q.filter((o) => o.option !== "SAME_DAY").every((o) => o.courierCode !== "LALAMOVE")).toBe(true);
  });
  it("does not offer Lalamove across cities", () => {
    const q = quoteShipping({ couriers: [jnt, lalamove], weightGrams: 1000, origin: { city: "Cebu City" }, destination: dest });
    expect(q.some((o) => o.courierCode === "LALAMOVE")).toBe(false);
  });
});
