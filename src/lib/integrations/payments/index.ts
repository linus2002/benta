import "server-only";
import type { PaymentProvider } from "./types";
import { sandboxProvider } from "./sandbox";
import { paymongoProvider } from "./paymongo";

const providers: Record<string, PaymentProvider> = {
  sandbox: sandboxProvider,
  paymongo: paymongoProvider,
};

/** Provider used for new online payments (env PAYMENTS_PROVIDER). */
export function activePaymentProvider(): PaymentProvider {
  const id = process.env.PAYMENTS_PROVIDER ?? "sandbox";
  if (id === "sandbox" && process.env.NODE_ENV === "production") {
    throw new Error("PAYMENTS_PROVIDER=sandbox is not allowed in production. Configure a real provider.");
  }
  const p = providers[id];
  if (!p) throw new Error(`Unknown PAYMENTS_PROVIDER "${id}"`);
  return p;
}

/** Look up a provider by id (for webhooks & refunds of existing payments). */
export function paymentProvider(id: string): PaymentProvider | null {
  return providers[id] ?? null;
}

export * from "./types";
