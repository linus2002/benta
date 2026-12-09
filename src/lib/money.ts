/** All money is integer centavos. */

const fmt = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", minimumFractionDigits: 2 });
const fmtShort = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 });

export function peso(centavos: number, opts?: { short?: boolean }) {
  const v = centavos / 100;
  if (opts?.short && Number.isInteger(v)) return fmtShort.format(v);
  return fmt.format(v);
}

export function toCentavos(pesos: number | string) {
  const n = typeof pesos === "string" ? Number(pesos.replace(/[,₱\s]/g, "")) : pesos;
  if (!Number.isFinite(n)) throw new Error("Invalid amount");
  return Math.round(n * 100);
}

export function toPesos(centavos: number) {
  return centavos / 100;
}

/** Basis-point percentage of an amount, rounded half-up. 1000 bps = 10%. */
export function bps(amount: number, rateBps: number) {
  return Math.round((amount * rateBps) / 10_000);
}

export function discountPercent(price: number, compareAt?: number | null) {
  if (!compareAt || compareAt <= price) return 0;
  return Math.round(((compareAt - price) / compareAt) * 100);
}

export function compactNumber(n: number) {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}
