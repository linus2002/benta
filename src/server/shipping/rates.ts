/**
 * Shipping fee calculation — pure functions (unit-tested).
 * Fee = base + perKg × ceil(kg)  (+ inter-island surcharge)  × option multiplier.
 */

/** On-demand couriers that only make same-city, same-day trips. */
export const SAME_DAY_ONLY = new Set(["LALAMOVE"]);

export type IslandGroup = "LUZON" | "VISAYAS" | "MINDANAO";

const VISAYAS = ["region vi", "region vii", "region viii", "western visayas", "central visayas", "eastern visayas", "negros island region", "nir"];
const MINDANAO = ["region ix", "region x", "region xi", "region xii", "region xiii", "caraga", "barmm", "bangsamoro", "zamboanga peninsula", "northern mindanao", "davao region", "soccsksargen"];

const VISAYAS_PROVINCES = ["cebu", "bohol", "iloilo", "negros", "leyte", "samar", "capiz", "aklan", "antique", "guimaras", "siquijor", "biliran"];
const MINDANAO_PROVINCES = ["davao", "cotabato", "zamboanga", "bukidnon", "misamis", "lanao", "agusan", "surigao", "sultan kudarat", "sarangani", "south cotabato", "maguindanao", "sulu", "basilan", "tawi-tawi", "dinagat", "camiguin", "general santos"];

export function islandGroup(regionOrProvince: string | null | undefined): IslandGroup {
  const v = (regionOrProvince ?? "").toLowerCase();
  if (VISAYAS.some((r) => v.includes(r)) || VISAYAS_PROVINCES.some((p) => v.includes(p))) return "VISAYAS";
  if (MINDANAO.some((r) => v.includes(r)) || MINDANAO_PROVINCES.some((p) => v.includes(p))) return "MINDANAO";
  return "LUZON";
}

export type CourierRate = {
  code: string;
  name: string;
  baseFee: number;
  perKgFee: number;
  interIslandSurcharge: number;
  etaDaysMin: number;
  etaDaysMax: number;
};

export type ShippingOptionCode = "STANDARD" | "EXPRESS" | "SAME_DAY";

export type ShippingQuote = {
  option: ShippingOptionCode;
  courierCode: string;
  label: string;
  fee: number;
  etaDaysMin: number;
  etaDaysMax: number;
};

export function quoteShipping(params: {
  couriers: CourierRate[];
  weightGrams: number;
  origin: { city?: string | null; province?: string | null; region?: string | null };
  destination: { city: string; province: string; region: string };
}): ShippingQuote[] {
  const kg = Math.max(1, Math.ceil(params.weightGrams / 1000));
  const fromGroup = islandGroup(params.origin.region ?? params.origin.province);
  const toGroup = islandGroup(params.destination.region || params.destination.province);
  const interIsland = fromGroup !== toGroup;
  const sameCity =
    !!params.origin.city && params.origin.city.trim().toLowerCase() === params.destination.city.trim().toLowerCase();

  const quotes: ShippingQuote[] = [];
  const sameDayCouriers = params.couriers.filter((c) => SAME_DAY_ONLY.has(c.code));
  params = { ...params, couriers: params.couriers.filter((c) => !SAME_DAY_ONLY.has(c.code)) };
  for (const c of params.couriers) {
    const fee = c.baseFee + c.perKgFee * kg + (interIsland ? c.interIslandSurcharge : 0);
    const extraDays = interIsland ? 2 : 0;
    quotes.push({
      option: "STANDARD",
      courierCode: c.code,
      label: `${c.name} Standard`,
      fee,
      etaDaysMin: c.etaDaysMin + extraDays,
      etaDaysMax: c.etaDaysMax + extraDays,
    });
  }
  const cheapest = [...quotes].sort((a, b) => a.fee - b.fee)[0];
  if (cheapest && params.couriers.length) {
    const fastest = params.couriers.reduce((a, b) => (a.etaDaysMin <= b.etaDaysMin ? a : b));
    const fFee = fastest.baseFee + fastest.perKgFee * kg + (interIsland ? fastest.interIslandSurcharge : 0);
    quotes.push({
      option: "EXPRESS",
      courierCode: fastest.code,
      label: `${fastest.name} Express`,
      fee: Math.round(fFee * 1.6),
      etaDaysMin: Math.max(1, fastest.etaDaysMin - 1 + (interIsland ? 1 : 0)),
      etaDaysMax: Math.max(1, fastest.etaDaysMin + (interIsland ? 1 : 0)),
    });
  }
  if (sameCity && params.couriers.some((c) => c.code === "INHOUSE")) {
    quotes.push({ option: "SAME_DAY", courierCode: "INHOUSE", label: "Same-day rider delivery", fee: 9900 + 1000 * (kg - 1), etaDaysMin: 0, etaDaysMax: 0 });
  } else if (sameCity && sameDayCouriers[0]) {
    // No Palengke riders here: fall back to an on-demand courier (e.g. Lalamove).
    const c = sameDayCouriers[0];
    quotes.push({ option: "SAME_DAY", courierCode: c.code, label: `${c.name} same-day`, fee: c.baseFee + c.perKgFee * (kg - 1), etaDaysMin: 0, etaDaysMax: 0 });
  }
  return quotes.sort((a, b) => a.fee - b.fee);
}

/** Rider earning for an in-house delivery: 70% of the shipping fee, min ₱60. */
export function riderFee(shippingFee: number) {
  return Math.max(6000, Math.round(shippingFee * 0.7));
}
