import type { PaymentMethod } from "@/generated/prisma/enums";

export type CreatePaymentInput = {
  paymentId: string;
  amount: number; // centavos
  method: PaymentMethod;
  description: string;
  lineItems: { name: string; amount: number; quantity: number }[];
  buyer: { name: string; email: string; phone?: string | null };
  successUrl: string;
  cancelUrl: string;
};

export type CreatePaymentResult = { providerRef: string; checkoutUrl: string };

export type WebhookEvent = {
  eventId: string;
  type: "paid" | "failed" | "expired" | "refunded" | "ignored";
  providerRef: string | null;
  providerPaymentId?: string | null;
  /** our Payment.id if the provider echoes metadata */
  paymentId?: string | null;
  amount?: number;
  raw: unknown;
};

export interface PaymentProvider {
  readonly id: string;
  readonly label: string;
  supports(method: PaymentMethod): boolean;
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  /** Verify signature and normalise. Throw on invalid signature. */
  parseWebhook(rawBody: string, headers: Headers): Promise<WebhookEvent>;
  refund(input: { providerPaymentId: string; amount: number; reason: string }): Promise<{ refundRef: string }>;
}

export const ONLINE_METHODS: PaymentMethod[] = ["GCASH", "MAYA", "CARD", "BANK_TRANSFER"];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  COD: "Cash on delivery",
  GCASH: "GCash",
  MAYA: "Maya",
  CARD: "Credit / debit card",
  BANK_TRANSFER: "Online banking / bank transfer",
};
