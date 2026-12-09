/**
 * DEV ONLY smoke test of the buyer purchase pipeline against the local database:
 *   cart → quote → placeOrder (sandbox GCash) → signed webhook → order TO_PROCESS,
 *   plus idempotency (same key twice) and a COD order.
 * Run: npx tsx --conditions=react-server scripts/smoke-checkout.ts
 */
import "dotenv/config";
import { randomUUID } from "node:crypto";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("disabled in production");
  const { db } = await import("@/server/db");
  const cart = await import("@/server/cart/service");
  const { quoteCheckout, placeOrder } = await import("@/server/checkout/service");
  const { handlePaymentWebhook } = await import("@/server/payments/service");
  const { sandboxSignature } = await import("@/lib/integrations/payments/sandbox");

  const user = await db.user.findUniqueOrThrow({ where: { email: "buyer2@palengke.test" } });
  const address = await db.address.findFirstOrThrow({ where: { userId: user.id } });
  const variant = await db.productVariant.findFirstOrThrow({
    where: { stock: { gte: 5 }, isActive: true, product: { status: "ACTIVE", store: { status: "ACTIVE", isOpen: true, ownerId: { not: user.id } } } },
    include: { product: { select: { storeId: true, name: true } } },
  });
  const ok = (cond: unknown, msg: string) => {
    if (!cond) throw new Error("FAIL: " + msg);
    console.log("  ✓", msg);
  };

  console.log("GCash (sandbox) flow");
  await cart.setAllSelected(user.id, false);
  await cart.addToCart(user.id, variant.id, 2);
  const input = { addressId: address.id, paymentMethod: "GCASH" as const, shipping: {}, storeVouchers: {} };
  const q = await quoteCheckout(user.id, input);
  ok(q.groups.length === 1 && q.grandTotal > 0, `quote ${q.grandTotal} for ${variant.product.name}`);

  const key = randomUUID();
  const r1 = await placeOrder(user, { ...input, idempotencyKey: key });
  const r2 = await placeOrder(user, { ...input, idempotencyKey: key });
  ok(r1.checkoutId === r2.checkoutId, "same idempotency key returns the same checkout");
  ok(r1.redirectTo.startsWith("/pay/sandbox/"), `redirects to gateway (${r1.redirectTo})`);

  const after = await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } });
  ok(after.stock === variant.stock - 2, `stock reserved (${variant.stock} → ${after.stock})`);

  const payment = await db.payment.findUniqueOrThrow({ where: { checkoutId: r1.checkoutId } });
  const body = JSON.stringify({ eventId: `sbxevt_${randomUUID()}`, outcome: "paid", providerRef: payment.providerRef, paymentId: payment.id, amount: payment.amount });
  const headers = new Headers({ "x-sandbox-signature": sandboxSignature(body) });
  await handlePaymentWebhook("sandbox", body, headers);
  await handlePaymentWebhook("sandbox", body, headers); // replay must be a no-op
  const orders = await db.order.findMany({ where: { checkoutId: r1.checkoutId } });
  ok(orders.every((o) => o.status === "TO_PROCESS"), `orders paid → ${orders.map((o) => o.status).join(",")}`);
  const pay = await db.payment.findUniqueOrThrow({ where: { id: payment.id } });
  ok(pay.status === "PAID", "payment PAID");

  let badSig = false;
  try { await handlePaymentWebhook("sandbox", body, new Headers({ "x-sandbox-signature": "deadbeef" })); } catch { badSig = true; }
  ok(badSig, "forged webhook signature rejected");

  console.log("COD flow");
  await cart.addToCart(user.id, variant.id, 1);
  const cod = await placeOrder(user, { ...input, paymentMethod: "COD", idempotencyKey: randomUUID() });
  const codOrders = await db.order.findMany({ where: { checkoutId: cod.checkoutId } });
  ok(cod.redirectTo === `/checkout/complete/${cod.checkoutId}` && codOrders.every((o) => o.status === "TO_PROCESS"), "COD order goes straight to TO_PROCESS");
  const cartLeft = await db.cartItem.count({ where: { cart: { userId: user.id }, variantId: variant.id } });
  ok(cartLeft === 0, "purchased items removed from cart");

  console.log("All checks passed.");
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
