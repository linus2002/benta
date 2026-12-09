import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { PaymentProvider, WebhookEvent } from "./types";

/**
 * Sandbox gateway for development & automated tests ONLY.
 * - Redirects the buyer to /pay/sandbox/<paymentId>, where they explicitly choose
 *   "approve" or "decline"; the choice is delivered through the same signed webhook
 *   path real providers use, so the full flow (webhook → idempotency → order update) runs.
 * - Refuses to load when NODE_ENV=production. Production must use a real provider.
 */
export function sandboxSignature(body: string) {
  const secret = process.env.APP_SECRET;
  if (!secret) throw new Error("APP_SECRET is required for the sandbox gateway");
  return createHmac("sha256", secret).update(body).digest("hex");
}

export const sandboxProvider: PaymentProvider = {
  id: "sandbox",
  label: "Sandbox (test mode)",
  supports: (m) => m !== "COD",

  async createPayment(input) {
    if (process.env.NODE_ENV === "production") throw new Error("Sandbox payments are disabled in production");
    const ref = `sbx_${randomUUID()}`;
    return { providerRef: ref, checkoutUrl: `/pay/sandbox/${input.paymentId}` };
  },

  async parseWebhook(rawBody, headers): Promise<WebhookEvent> {
    const sig = headers.get("x-sandbox-signature") ?? "";
    const expected = sandboxSignature(rawBody);
    if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      throw new Error("Invalid sandbox signature");
    }
    const body = JSON.parse(rawBody) as { eventId: string; outcome: "paid" | "failed"; providerRef: string; paymentId: string; amount: number };
    return {
      eventId: body.eventId,
      type: body.outcome,
      providerRef: body.providerRef,
      providerPaymentId: body.outcome === "paid" ? `sbxpay_${body.eventId}` : null,
      paymentId: body.paymentId,
      amount: body.amount,
      raw: body,
    };
  },

  async refund({ amount }) {
    if (process.env.NODE_ENV === "production") throw new Error("Sandbox payments are disabled in production");
    return { refundRef: `sbxref_${randomUUID()}_${amount}` };
  },
};
