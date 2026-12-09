import { handlePaymentWebhook } from "@/server/payments/service";

/**
 * Payment provider webhooks. Signature is verified by the provider adapter
 * against the RAW body; processing is idempotent per provider event id.
 */
export async function POST(req: Request, ctx: RouteContext<"/api/webhooks/payments/[provider]">) {
  const { provider } = await ctx.params;
  const raw = await req.text();
  if (raw.length > 256 * 1024) return new Response("Payload too large", { status: 413 });
  try {
    const result = await handlePaymentWebhook(provider, raw, req.headers);
    return Response.json(result);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "error";
    const isAuth = /signature|stale|Missing/i.test(msg);
    console.error(`[webhook:${provider}]`, msg);
    // 401 for bad signatures (don't retry); 500 lets the provider retry transient failures.
    return new Response(isAuth ? "Invalid signature" : "Error", { status: isAuth ? 401 : 500 });
  }
}
