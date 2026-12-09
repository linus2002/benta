import { describe, expect, it } from "vitest";
import { islandGroup, quoteShipping, riderFee, type CourierRate } from "@/server/shipping/rates";
import { bps, discountPercent, peso, toCentavos } from "@/lib/money";
import { slugify } from "@/lib/slug";
import { directionsUrl, wazeUrl } from "@/lib/maps";

const jnt: CourierRate = { code: "JNT", name: "J&T", baseFee: 5000, perKgFee: 2000, interIslandSurcharge: 4000, etaDaysMin: 2, etaDaysMax: 4 };
const inhouse: CourierRate = { code: "INHOUSE", name: "Rider", baseFee: 6000, perKgFee: 1000, interIslandSurcharge: 0, etaDaysMin: 1, etaDaysMax: 2 };

describe("shipping", () => {
  it("classifies island groups by region or province", () => {
    expect(islandGroup("Central Visayas")).toBe("VISAYAS");
    expect(islandGroup("Davao del Sur")).toBe("MINDANAO");
    expect(islandGroup("NCR")).toBe("LUZON");
    expect(islandGroup(null)).toBe("LUZON");
  });
  it("adds the inter-island surcharge and rounds weight up", () => {
    const q = quoteShipping({ couriers: [jnt], weightGrams: 1200, origin: { city: "Makati", region: "NCR" }, destination: { city: "Cebu City", province: "Cebu", region: "Central Visayas" } });
    const std = q.find((x) => x.option === "STANDARD")!;
    expect(std.fee).toBe(5000 + 2000 * 2 + 4000);
  });
  it("offers same-day rider delivery only within the same city", () => {
    const same = quoteShipping({ couriers: [jnt, inhouse], weightGrams: 500, origin: { city: "Makati", region: "NCR" }, destination: { city: "makati ", province: "Metro Manila", region: "NCR" } });
    const other = quoteShipping({ couriers: [jnt, inhouse], weightGrams: 500, origin: { city: "Makati", region: "NCR" }, destination: { city: "Quezon City", province: "Metro Manila", region: "NCR" } });
    expect(same.some((q) => q.option === "SAME_DAY")).toBe(true);
    expect(other.some((q) => q.option === "SAME_DAY")).toBe(false);
  });
  it("quotes are sorted cheapest first", () => {
    const q = quoteShipping({ couriers: [jnt, inhouse], weightGrams: 500, origin: { city: "Makati", region: "NCR" }, destination: { city: "Makati", province: "Metro Manila", region: "NCR" } });
    expect(q.map((x) => x.fee)).toEqual([...q.map((x) => x.fee)].sort((a, b) => a - b));
  });
  it("rider fee is 70% of shipping with a ₱60 floor", () => {
    expect(riderFee(9900)).toBe(6930);
    expect(riderFee(5000)).toBe(6000);
  });
});

describe("money & helpers", () => {
  it("formats pesos", () => {
    expect(peso(129_950)).toBe("₱1,299.50");
    expect(peso(50_000, { short: true })).toBe("₱500");
  });
  it("parses peso input to centavos", () => {
    expect(toCentavos("₱1,299.50")).toBe(129_950);
    expect(toCentavos(0.1 + 0.2)).toBe(30);
    expect(() => toCentavos("abc")).toThrow();
  });
  it("basis points and discount percent", () => {
    expect(bps(10_000, 1250)).toBe(1250);
    expect(discountPercent(7_500, 10_000)).toBe(25);
    expect(discountPercent(10_000, 9_000)).toBe(0);
  });
  it("slugify strips accents and symbols", () => {
    expect(slugify("Kape ng Batangas — Barako 500g!")).toBe("kape-ng-batangas-barako-500g");
    expect(slugify("Piña Cloth Señorita").startsWith("pina-cloth-senorita")).toBe(true);
    expect(slugify("x".repeat(100), 10).length).toBeLessThanOrEqual(10);
  });
  it("map links prefer coordinates", () => {
    expect(directionsUrl({ lat: 14.5, lng: 121, text: "Makati" })).toContain("destination=14.5%2C121");
    expect(directionsUrl({ text: "1 Ayala Ave, Makati" })).toContain("1%20Ayala%20Ave");
    expect(wazeUrl({ lat: 14.5, lng: 121, text: "" })).toBe("https://waze.com/ul?ll=14.5,121&navigate=yes");
  });
});
