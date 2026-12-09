import "server-only";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { AppError } from "@/server/errors";
import type { ShipmentStatus } from "@/generated/prisma/enums";

/**
 * Courier integration layer.
 *
 * - INHOUSE: Palengke riders (booked internally, tracked by the rider app).
 * - LALAMOVE: real API (v3) when LALAMOVE_API_KEY/SECRET are set. Same-city, same-day.
 * - JNT / LBC / NINJAVAN / FLASH: their booking APIs are partner-only. In production
 *   the seller books with the courier and types the tracking number ("manual").
 *   Updates arrive through the signed webhook (/api/webhooks/couriers/[code]).
 * - Sandbox: in development, couriers without credentials use a simulated courier
 *   that books instantly and moves the parcel along every couple of minutes. It is
 *   refused in production, and its tracking numbers start with "SBX-".
 */

export type Party = { name: string; phone: string | null; address: string; city: string | null; province: string | null; lat: number | null; lng: number | null };

export type BookInput = {
  orderNumber: string;
  weightGrams: number;
  pickup: Party;
  dropoff: Party;
  codAmount: number | null; // centavos
  itemSummary: string;
};

export type Booking = { trackingNumber: string; externalRef?: string; labelUrl?: string; sandbox?: boolean };
export type TrackRef = { trackingNumber: string; externalRef: string | null; createdAt: Date; status: ShipmentStatus };
export type TrackUpdate = { status: ShipmentStatus; description: string };

export type CourierMode = "api" | "sandbox" | "manual" | "internal";

export interface CourierAdapter {
  code: string;
  mode(): CourierMode;
  /** null = manual mode (seller enters the courier's tracking number). */
  book(input: BookInput): Promise<Booking | null>;
  /** Latest status from the courier, or null if unknown / unchanged. */
  track?(ref: TrackRef): Promise<TrackUpdate | null>;
  cancel?(ref: TrackRef): Promise<void>;
}

// ── Sandbox courier (development only) ─────────────────────────────

export function courierSandboxEnabled() {
  if (process.env.NODE_ENV === "production") return false;
  return process.env.COURIER_SANDBOX !== "0";
}

/** Minutes after booking at which the simulated parcel reaches each stage. */
const SANDBOX_TIMELINE: [number, ShipmentStatus, string][] = [
  [2, "PICKED_UP", "Parcel picked up by courier (sandbox)"],
  [4, "IN_TRANSIT", "Arrived at sorting hub (sandbox)"],
  [6, "OUT_FOR_DELIVERY", "Out for delivery (sandbox)"],
  [8, "DELIVERED", "Delivered to recipient (sandbox)"],
];

export function sandboxStatusAt(bookedAt: Date, now = new Date()): TrackUpdate | null {
  const mins = (now.getTime() - bookedAt.getTime()) / 60_000;
  let hit: TrackUpdate | null = null;
  for (const [m, status, description] of SANDBOX_TIMELINE) if (mins >= m) hit = { status, description };
  return hit;
}

const sandboxBook = (code: string): Booking => ({
  trackingNumber: `SBX-${code}-${randomBytes(4).toString("hex").toUpperCase()}`,
  externalRef: "sandbox",
  sandbox: true,
});

/** Partner-only couriers: sandbox in dev, manual (typed tracking number) in production. */
const partnerOnly = (code: string): CourierAdapter => ({
  code,
  mode: () => (courierSandboxEnabled() ? "sandbox" : "manual"),
  async book() {
    return courierSandboxEnabled() ? sandboxBook(code) : null;
  },
  async track(ref) {
    return ref.externalRef === "sandbox" ? sandboxStatusAt(ref.createdAt) : null;
  },
});

// ── Lalamove (API v3) ──────────────────────────────────────────────

const LALAMOVE_STATUS: Record<string, TrackUpdate> = {
  ASSIGNING_DRIVER: { status: "AWAITING_PICKUP", description: "Lalamove is assigning a driver" },
  ON_GOING: { status: "AWAITING_PICKUP", description: "Lalamove driver is on the way to the store" },
  PICKED_UP: { status: "OUT_FOR_DELIVERY", description: "Lalamove driver picked up the parcel and is heading to you" },
  COMPLETED: { status: "DELIVERED", description: "Delivered by Lalamove" },
  CANCELED: { status: "FAILED", description: "Lalamove order was cancelled" },
  REJECTED: { status: "FAILED", description: "Lalamove order was rejected" },
  EXPIRED: { status: "FAILED", description: "No Lalamove driver was found in time" },
};
export const mapLalamoveStatus = (s: string) => LALAMOVE_STATUS[s] ?? null;

export function lalamoveSignature(secret: string, timestamp: string, method: string, path: string, body: string) {
  return createHmac("sha256", secret).update(`${timestamp}\r\n${method}\r\n${path}\r\n\r\n${body}`).digest("hex");
}

const lalamoveConfigured = () => !!process.env.LALAMOVE_API_KEY && !!process.env.LALAMOVE_API_SECRET;

async function lalamove<T>(method: "GET" | "POST" | "DELETE", path: string, data?: unknown): Promise<T> {
  const base = process.env.LALAMOVE_ENV === "production" ? "https://rest.lalamove.com" : "https://rest.sandbox.lalamove.com";
  const body = data === undefined ? "" : JSON.stringify({ data });
  const ts = Date.now().toString();
  const sig = lalamoveSignature(process.env.LALAMOVE_API_SECRET!, ts, method, path, body);
  const res = await fetch(base + path, {
    method,
    headers: {
      Authorization: `hmac ${process.env.LALAMOVE_API_KEY}:${ts}:${sig}`,
      Market: process.env.LALAMOVE_MARKET ?? "PH",
      "Request-ID": randomUUID(),
      "Content-Type": "application/json",
    },
    body: body || undefined,
  });
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!res.ok) throw new Error(`Lalamove ${method} ${path} → ${res.status}: ${text.slice(0, 300)}`);
  return (JSON.parse(text) as { data: T }).data;
}

const stop = (p: Party) => {
  if (p.lat == null || p.lng == null) {
    throw new AppError(`Lalamove needs a map pin for ${p.name}'s address. Add the location, then try again.`, "VALIDATION");
  }
  return { coordinates: { lat: String(p.lat), lng: String(p.lng) }, address: [p.address, p.city, p.province].filter(Boolean).join(", ") };
};

const lalamoveAdapter: CourierAdapter = {
  code: "LALAMOVE",
  mode: () => (lalamoveConfigured() ? "api" : courierSandboxEnabled() ? "sandbox" : "manual"),
  async book(input) {
    if (!lalamoveConfigured()) return courierSandboxEnabled() ? sandboxBook("LALAMOVE") : null;
    const quote = await lalamove<{ quotationId: string; stops: { stopId: string }[] }>("POST", "/v3/quotations", {
      serviceType: process.env.LALAMOVE_SERVICE_TYPE ?? "MOTORCYCLE",
      language: "en_PH",
      stops: [stop(input.pickup), stop(input.dropoff)],
      item: { quantity: "1", weight: input.weightGrams <= 5000 ? "LESS_THAN_5KG" : "5_TO_10KG", categories: ["OTHERS"], handlingInstructions: [] },
    });
    const [from, to] = quote.stops;
    const order = await lalamove<{ orderId: string; shareLink?: string }>("POST", "/v3/orders", {
      quotationId: quote.quotationId,
      sender: { stopId: from.stopId, name: input.pickup.name, phone: input.pickup.phone ?? "" },
      recipients: [{ stopId: to.stopId, name: input.dropoff.name, phone: input.dropoff.phone ?? "", remarks: `Order ${input.orderNumber}${input.codAmount ? ` · COLLECT ₱${(input.codAmount / 100).toFixed(2)}` : ""}` }],
      isPODEnabled: true,
      metadata: { orderNumber: input.orderNumber },
    });
    return { trackingNumber: `LLM-${order.orderId}`, externalRef: order.orderId, labelUrl: order.shareLink };
  },
  async track(ref) {
    if (ref.externalRef === "sandbox") return sandboxStatusAt(ref.createdAt);
    if (!ref.externalRef || !lalamoveConfigured()) return null;
    const o = await lalamove<{ status: string }>("GET", `/v3/orders/${ref.externalRef}`);
    return mapLalamoveStatus(o.status);
  },
  async cancel(ref) {
    if (ref.externalRef && ref.externalRef !== "sandbox" && lalamoveConfigured()) await lalamove("DELETE", `/v3/orders/${ref.externalRef}`);
  },
};

// ── Registry ───────────────────────────────────────────────────────

export const courierAdapters: Record<string, CourierAdapter> = {
  INHOUSE: {
    code: "INHOUSE",
    mode: () => "internal",
    async book() {
      return { trackingNumber: "PLKX" + randomBytes(5).toString("hex").toUpperCase() };
    },
  },
  LALAMOVE: lalamoveAdapter,
  JNT: partnerOnly("JNT"),
  LBC: partnerOnly("LBC"),
  NINJAVAN: partnerOnly("NINJAVAN"),
  FLASH: partnerOnly("FLASH"),
};

/** Seller UI: can this courier be booked with one click (no typed tracking number)? */
export const courierAutoBooks = (code: string) => (courierAdapters[code]?.mode() ?? "manual") !== "manual";
export const courierMode = (code: string): CourierMode => courierAdapters[code]?.mode() ?? "manual";
