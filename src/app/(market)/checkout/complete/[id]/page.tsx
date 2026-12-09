import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { db } from "@/server/db";
import { PAYMENT_METHOD_LABEL } from "@/lib/integrations/payments/types";
import { PrintButton } from "@/components/common/print-button";
import { StatusPill, orderTone } from "@/components/common/primitives";
import { ORDER_STATUS_LABEL } from "@/server/orders/state";
import { buttonVariants } from "@/components/ui/button";
import { peso } from "@/lib/money";
import { site } from "@/config/site";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Order placed" };

type Addr = { recipient: string; phone: string; line1: string; line2?: string | null; barangay: string; city: string; province: string; postalCode: string };

export default async function CheckoutCompletePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserPage(`/checkout/complete/${id}`);
  const checkout = await db.checkout.findFirst({
    where: { id, userId: user.id },
    include: {
      payment: true,
      orders: { orderBy: { createdAt: "asc" }, include: { store: { select: { name: true } }, items: true } },
    },
  });
  if (!checkout) notFound();
  const pay = checkout.payment;
  const addr = checkout.shippingAddress as unknown as Addr;
  const isCod = checkout.paymentMethod === "COD";
  const failed = pay && ["FAILED", "EXPIRED"].includes(pay.status);
  const awaiting = !isCod && pay?.status === "PENDING";

  return (
    <div className="container-page max-w-3xl space-y-6 py-8">
      <div className="rounded-2xl border bg-card p-6 text-center print:border-0">
        {failed ? <XCircle className="mx-auto size-12 text-sale" /> : awaiting ? <Clock className="mx-auto size-12 text-amber-600" /> : <CheckCircle2 className="mx-auto size-12 text-success" />}
        <h1 className="mt-3 text-xl font-semibold">
          {failed ? "Payment was not completed" : awaiting ? "Waiting for payment" : isCod ? "Order placed!" : "Payment received — thank you!"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {failed
            ? "Your order was cancelled and the items were released. You can try again from your cart."
            : awaiting
              ? "Complete your payment to confirm the order. Unpaid orders are cancelled automatically after 30 minutes."
              : isCod
                ? `Please prepare ${peso(checkout.grandTotal)} for the rider. We'll notify you as your order moves.`
                : "Sellers have been notified and will prepare your items."}
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2 print:hidden">
          {awaiting && pay?.checkoutUrl && <a href={pay.checkoutUrl} className={buttonVariants()}>Pay now</a>}
          {failed && <Link href="/cart" className={buttonVariants()}>Back to cart</Link>}
          <Link href="/account/orders" className={buttonVariants({ variant: awaiting || failed ? "outline" : "default" })}>View my orders</Link>
          <PrintButton />
        </div>
      </div>

      {/* Receipt */}
      <article className="rounded-2xl border bg-card p-6 text-sm print:border-0 print:p-0">
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b pb-4">
          <div>
            <p className="text-lg font-semibold">{site.name}</p>
            <p className="text-muted-foreground">Official receipt summary</p>
          </div>
          <div className="text-right">
            <p>Ref: <span className="font-mono">{checkout.id.slice(-10).toUpperCase()}</span></p>
            <p className="text-muted-foreground">{format(checkout.createdAt, "MMM d, yyyy h:mm a")}</p>
          </div>
        </header>
        <div className="mb-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1 font-medium">Deliver to</p>
            <p>{addr.recipient} · {addr.phone}</p>
            <p className="text-muted-foreground">{[addr.line1, addr.line2, addr.barangay, addr.city, addr.province, addr.postalCode].filter(Boolean).join(", ")}</p>
          </div>
          <div>
            <p className="mb-1 font-medium">Payment</p>
            <p>{PAYMENT_METHOD_LABEL[checkout.paymentMethod]}</p>
            <p className="text-muted-foreground">Status: {isCod ? "Pay on delivery" : pay?.status.toLowerCase()}{pay?.paidAt ? ` · ${format(pay.paidAt, "MMM d, h:mm a")}` : ""}</p>
            {pay?.provider === "sandbox" && <p className="text-xs text-amber-700">Sandbox test payment — no real funds.</p>}
          </div>
        </div>
        {checkout.orders.map((o) => (
          <section key={o.id} className="mb-4 rounded-xl border p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium">{o.store.name}</p>
              <div className="flex items-center gap-2">
                <Link href={`/account/orders/${o.id}`} className="font-mono text-xs text-primary hover:underline">{o.number}</Link>
                <StatusPill tone={orderTone(o.status)}>{ORDER_STATUS_LABEL[o.status]}</StatusPill>
              </div>
            </div>
            <table className="w-full">
              <tbody>
                {o.items.map((i) => (
                  <tr key={i.id} className="align-top">
                    <td className="py-1">{i.productName}{i.variantName !== "Default" && <span className="text-muted-foreground"> · {i.variantName}</span>}</td>
                    <td className="py-1 text-right text-muted-foreground">{i.quantity} × {peso(i.unitPrice)}</td>
                    <td className="w-28 py-1 text-right">{peso(i.unitPrice * i.quantity)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="mt-2 space-y-0.5 border-t pt-2 text-right text-muted-foreground">
              <div>Shipping: {peso(o.shippingFee)}</div>
              {o.discount + o.platformDiscount + o.shippingDiscount > 0 && <div className="text-success">Discounts: −{peso(o.discount + o.platformDiscount + o.shippingDiscount)}</div>}
              <div className="font-medium text-foreground">Order total: {peso(o.total)}</div>
            </dl>
          </section>
        ))}
        <dl className="ml-auto max-w-xs space-y-1">
          <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{peso(checkout.subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Shipping</dt><dd>{peso(checkout.shippingTotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Discounts</dt><dd>−{peso(checkout.discountTotal)}</dd></div>
          <div className="flex justify-between border-t pt-1 text-base font-semibold"><dt>Grand total</dt><dd>{peso(checkout.grandTotal)}</dd></div>
        </dl>
      </article>
    </div>
  );
}
