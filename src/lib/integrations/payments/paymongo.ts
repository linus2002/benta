import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { PaymentMethod } from "@/generated/prisma/enums";
import type { PaymentProvider, WebhookEvent } from "./types";

/**
 * PayMongo (https://developers.paymongo.com) — supports GCash, Maya, cards and
 * online banking via Checkout Sessions. Use test keys (sk_test_…) for staging.
 */
const API = "https://api.paymongo.com/v1";

const METHOD_TYPES: Record<PaymentMethod, string[]> = {
  GCASH: ["gcash"],
  MAYA: ["paymaya"],
  CARD: ["card"],
  BANK_TRANSFER: ["dob", "dob_ubp", "brankas_bdo", "brankas_landbank", "brankas_metrobank"],
  COD: [],
};

function authHeader() {
  const key = process.env.PAYMONGO_SECRET_KEY;
  if (!key) throw new Error("PAYMONGO_SECRET_KEY is not configured");
  return "Basic " + Buffer.from(key + ":").toString("base64");
}

async function call<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(API + path, {
    method: "POST",
    headers: { Authorization: authHeader(), "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as T & { errors?: { detail: string }[] };
  if (!res.ok) throw new Error("PayMongo: " + (json.errors?.map((e) => e.detail).join("; ") ?? res.statusText));
  return json;
}

export const paymongoProvider: PaymentProvider = {
  id: "paymongo",
  label: "PayMongo",
  supports: (m) => m !== "COD",

  async createPayment(input) {
    type R = { data: { id: string; attributes: { checkout_url: string } } };
    const r = await call<R>("/checkout_sessions", {
      data: {
        attributes: {
          billing: { name: input.buyer.name, email: input.buyer.email, phone: input.buyer.phone ?? undefined },
          line_items: input.lineItems.map((l) => ({ name: l.name.slice(0, 250), amount: l.amount, currency: "PHP", quantity: l.quantity })),
          payment_method_types: METHOD_TYPES[input.method],
          description: input.description,
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          reference_number: input.paymentId,
          send_email_receipt: true,
          metadata: { payment_id: input.paymentId },
        },
      },
    });
    return { providerRef: r.data.id, checkoutUrl: r.data.attributes.checkout_url };
  },

  async parseWebhook(rawBody, headers): Promise<WebhookEvent> {
    const secret = process.env.PAYMONGO_WEBHOOK_SECRET;
    if (!secret) throw new Error("PAYMONGO_WEBHOOK_SECRET is not configured");
    const header = headers.get("paymongo-signature") ?? "";
    const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=") as [string, string]));
    const t = parts.t;
    const provided = process.env.PAYMONGO_SECRET_KEY?.startsWith("sk_live") ? parts.li : parts.te;
    if (!t || !provided) throw new Error("Missing PayMongo signature");
    if (Math.abs(Date.now() / 1000 - Number(t)) > 300) throw new Error("Stale PayMongo webhook");
    const expected = createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex");
    if (provided.length !== expected.length || !timingSafeEqual(Buffer.from(provided), Buffer.from(expected)))
      throw new Error("Invalid PayMongo signature");

    const evt = JSON.parse(rawBody) as {
      data: {
        id: string;
        attributes: {
          type: string;
          data: { id: string; attributes: { metadata?: { payment_id?: string }; payments?: { id: string; attributes: { amount: number } }[]; amount?: number } };
        };
      };
    };
    const a = evt.data.attributes;
    const obj = a.data;
    const type: WebhookEvent["type"] =
      a.type === "checkout_session.payment.paid" ? "paid"
      : a.type === "payment.failed" ? "failed"
      : a.type === "payment.refunded" ? "refunded"
      : "ignored";
    return {
      eventId: evt.data.id,
      type,
      providerRef: obj.id?.startsWith("cs_") ? obj.id : null,
      providerPaymentId: obj.attributes.payments?.[0]?.id ?? (obj.id?.startsWith("pay_") ? obj.id : null),
      paymentId: obj.attributes.metadata?.payment_id ?? null,
      amount: obj.attributes.payments?.[0]?.attributes.amount ?? obj.attributes.amount,
      raw: evt,
    };
  },

  async refund({ providerPaymentId, amount, reason }) {
    type R = { data: { id: string } };
    const r = await call<R>("/refunds", {
      data: { attributes: { amount, payment_id: providerPaymentId, reason: "requested_by_customer", notes: reason.slice(0, 250) } },
    });
    return { refundRef: r.data.id };
  },
};
