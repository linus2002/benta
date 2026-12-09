/**
 * Order risk rules: pure and explainable (every point comes with a reason a
 * person can check). Tuned for COD abuse, account farming and voucher abuse.
 */
export type OrderSignals = {
  paymentMethod: string;
  orderTotal: number; // centavos
  discountShare: number; // 0..1 of subtotal covered by vouchers
  maxLineQuantity: number;
  accountAgeHours: number;
  phoneVerified: boolean;
  /** Earlier orders of this buyer that failed delivery or were refused (RTS). */
  failedDeliveries: number;
  /** Other checkouts by this buyer in the past hour. */
  recentCheckouts: number;
  /** Other accounts using the same delivery phone or street address. */
  accountsSharingAddress: number;
  /** Other accounts seen signing in from the same IP in the past 30 days. */
  accountsSharingIp: number;
};

export type RiskReason = { code: string; label: string; points: number };
export type RiskLevel = "LOW" | "MEDIUM" | "HIGH";

export const RISK_THRESHOLDS = { MEDIUM: 30, HIGH: 60 } as const;

const peso = (c: number) => `₱${Math.round(c / 100).toLocaleString("en-PH")}`;

export function scoreOrderRisk(s: OrderSignals): { score: number; level: RiskLevel; reasons: RiskReason[] } {
  const reasons: RiskReason[] = [];
  const add = (code: string, label: string, points: number) => reasons.push({ code, label, points });
  const cod = s.paymentMethod === "COD";

  if (s.accountAgeHours < 24) add("NEW_ACCOUNT", "Account created less than a day ago", 15);
  else if (s.accountAgeHours < 24 * 7) add("YOUNG_ACCOUNT", "Account is less than a week old", 5);

  if (cod && s.orderTotal >= 1_000_000) add("COD_LARGE", `Large COD order (${peso(s.orderTotal)})`, 25);
  else if (cod && s.orderTotal >= 500_000) add("COD_HIGH", `COD order above ₱5,000 (${peso(s.orderTotal)})`, 15);

  if (s.failedDeliveries > 0) {
    add("FAILED_DELIVERIES", `${s.failedDeliveries} earlier order${s.failedDeliveries === 1 ? "" : "s"} failed delivery or was refused`, Math.min(40, 20 * s.failedDeliveries));
  }
  if (s.recentCheckouts >= 3) add("VELOCITY", `${s.recentCheckouts} other checkouts in the last hour`, 20);

  if (s.accountsSharingAddress >= 2) add("SHARED_ADDRESS", `Delivery phone/address used by ${s.accountsSharingAddress} other accounts`, 20);
  else if (s.accountsSharingAddress === 1) add("SHARED_ADDRESS", "Delivery phone/address used by another account", 10);

  if (s.accountsSharingIp >= 3) add("SHARED_IP", `Same network as ${s.accountsSharingIp} other accounts`, 15);
  else if (s.accountsSharingIp >= 1) add("SHARED_IP", `Same network as ${s.accountsSharingIp} other account${s.accountsSharingIp === 1 ? "" : "s"}`, 5);

  if (s.maxLineQuantity >= 10) add("BULK_QTY", `${s.maxLineQuantity} units of one item`, 10);
  if (s.discountShare >= 0.5) add("HEAVY_DISCOUNT", `Vouchers cover ${Math.round(s.discountShare * 100)}% of the order`, 10);
  if (!s.phoneVerified && s.orderTotal >= 500_000) add("UNVERIFIED_PHONE", "Mobile number not verified", 10);

  const score = Math.min(100, reasons.reduce((a, r) => a + r.points, 0));
  const level: RiskLevel = score >= RISK_THRESHOLDS.HIGH ? "HIGH" : score >= RISK_THRESHOLDS.MEDIUM ? "MEDIUM" : "LOW";
  return { score, level, reasons };
}

/** Normalizes a street address so "12 Mabini St." and "12 mabini st" match. */
export function addressKey(a: { line1?: string | null; barangay?: string | null; city?: string | null }) {
  const norm = (v?: string | null) => (v ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\b(street|st|avenue|ave|road|rd)\b/g, "").replace(/\s+/g, " ").trim();
  return [norm(a.line1), norm(a.barangay), norm(a.city)].join("|");
}
