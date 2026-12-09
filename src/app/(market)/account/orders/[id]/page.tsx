import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, MapPin, Store, Truck } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { getBuyerOrder } from "@/server/orders/service";
import { ORDER_STATUS_LABEL, RETURN_WINDOW_DAYS } from "@/server/orders/state";
import { PAYMENT_METHOD_LABEL } from "@/lib/integrations/payments/types";
import { Img, KeyValue, PageHeader, StatusPill, orderTone } from "@/components/common/primitives";
import { CancelOrder, ConfirmReceived, OpenDispute, RequestReturn } from "@/components/account/order-actions";
import { ChatSellerButton } from "@/components/product/product-interactions";
import { buttonVariants } from "@/components/ui/button";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Order details" };

type Addr = { recipient: string; phone: string; line1: string; line2?: string | null; barangay: string; city: string; province: string; postalCode: string };

const STEPS = [
  { key: "PLACED", label: "Placed" },
  { key: "TO_PROCESS", label: "Paid / confirmed" },
  { key: "SHIPPED", label: "Shipped" },
  { key: "DELIVERED", label: "Delivered" },
  { key: "COMPLETED", label: "Completed" },
];
const RANK: Record<string, number> = { PENDING_PAYMENT: 0, TO_PROCESS: 1, READY_TO_SHIP: 1, SHIPPED: 2, FAILED_DELIVERY: 2, DELIVERED: 3, RETURN_REQUESTED: 3, COMPLETED: 4 };

const msSince = (d: Date) => Date.now() - d.getTime();

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserPage(`/account/orders/${id}`);
  const order = await getBuyerOrder(user.id, id);
  if (!order) notFound();
  const addr = order.checkout.shippingAddress as unknown as Addr;
  const pay = order.checkout.payment;
  const rank = RANK[order.status] ?? -1;
  const s = order.status;
  const withinReturn = order.deliveredAt && msSince(order.deliveredAt) < RETURN_WINDOW_DAYS * 86400_000;
  const openDispute = order.disputes.find((d) => ["OPEN", "UNDER_REVIEW"].includes(d.status));
  const rider = order.shipment?.assignments[0]?.rider;
  const here = `/account/orders/${id}`;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Order ${order.number}`}
        description={`Placed ${format(order.createdAt, "MMM d, yyyy h:mm a")}`}
        back={{ href: "/account/orders", label: "My orders" }}
        actions={<StatusPill tone={orderTone(s)}>{ORDER_STATUS_LABEL[s]}</StatusPill>}
      />

      {/* Progress */}
      {rank >= 0 && (
        <ol className="grid grid-cols-5 gap-1 rounded-xl border bg-card p-4 text-center text-xs">
          {STEPS.map((st, i) => (
            <li key={st.key} className="flex flex-col items-center gap-1.5">
              <span className={cn("flex size-7 items-center justify-center rounded-full border-2", i <= rank ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground")}>
                {i <= rank ? <Check className="size-4" /> : i + 1}
              </span>
              <span className={i <= rank ? "font-medium" : "text-muted-foreground"}>{st.label}</span>
            </li>
          ))}
        </ol>
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-2">
        {s === "PENDING_PAYMENT" && pay?.status === "PENDING" && pay.checkoutUrl && <a href={pay.checkoutUrl} className={buttonVariants()}>Pay now</a>}
        {["PENDING_PAYMENT", "TO_PROCESS"].includes(s) && <CancelOrder orderId={order.id} />}
        {["SHIPPED", "DELIVERED"].includes(s) && <ConfirmReceived orderId={order.id} />}
        {s === "DELIVERED" && withinReturn && <RequestReturn orderId={order.id} />}
        {s === "COMPLETED" && order.items.some((i) => !i.review) && <Link href="/account/reviews" className={buttonVariants()}>Rate products</Link>}
        <ChatSellerButton storeId={order.store.id} orderId={order.id} loggedIn next={here} variant="outline" size="default" label="Chat with seller" />
        {order.shipment && <Link href={`/track?n=${order.shipment.trackingNumber}`} className={buttonVariants({ variant: "outline" })}><Truck /> Track</Link>}
        {!openDispute && ["RETURN_REQUESTED", "DELIVERED", "FAILED_DELIVERY", "SHIPPED"].includes(s) && <OpenDispute orderId={order.id} />}
      </div>

      {order.cancelReason && <p className="rounded-xl bg-sale/5 p-3 text-sm text-sale">Cancelled{order.cancelledBy ? ` by ${order.cancelledBy.toLowerCase()}` : ""}: {order.cancelReason}</p>}
      {order.returnRequest && (
        <div className="rounded-xl border p-4 text-sm">
          <p className="font-medium">Return request · <span className="font-normal">{order.returnRequest.status.replaceAll("_", " ").toLowerCase()}</span></p>
          <p className="text-muted-foreground">{order.returnRequest.reason}{order.returnRequest.details ? ` — ${order.returnRequest.details}` : ""}</p>
          {order.returnRequest.sellerNote && <p className="mt-1">Seller: {order.returnRequest.sellerNote}</p>}
          <p className="mt-1">Refund amount: {peso(order.returnRequest.refundAmount)}</p>
        </div>
      )}
      {openDispute && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Dispute {openDispute.status.replace("_", " ").toLowerCase()}: {openDispute.reason}. Our team will contact you.</p>}
      {order.refunds.length > 0 && (
        <div className="rounded-xl border p-4 text-sm">
          <p className="mb-1 font-medium">Refunds</p>
          {order.refunds.map((r) => <p key={r.id}>{peso(r.amount)} · {r.status.toLowerCase()} · {format(r.createdAt, "MMM d")}</p>)}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border bg-card p-4 text-sm">
          <h2 className="mb-2 flex items-center gap-2 font-semibold"><MapPin className="size-4 text-primary" /> Delivery address</h2>
          <p>{addr.recipient} · {addr.phone}</p>
          <p className="text-muted-foreground">{[addr.line1, addr.line2, addr.barangay, addr.city, addr.province, addr.postalCode].filter(Boolean).join(", ")}</p>
        </section>
        <section className="rounded-xl border bg-card p-4 text-sm">
          <h2 className="mb-2 flex items-center gap-2 font-semibold"><Truck className="size-4 text-primary" /> Shipping</h2>
          {order.shipment ? (
            <KeyValue items={[
              ["Courier", order.shipment.courierCode],
              ["Tracking no.", <span key="t" className="font-mono">{order.shipment.trackingNumber}</span>],
              ["Status", order.shipment.status.replaceAll("_", " ").toLowerCase()],
              ...(rider ? [["Rider", `${rider.user.name}${rider.user.phone ? ` · ${rider.user.phone}` : ""}`] as [string, string]] : []),
              ...(order.shipment.estimatedDelivery ? [["ETA", format(order.shipment.estimatedDelivery, "MMM d")] as [string, string]] : []),
            ]} />
          ) : <p className="text-muted-foreground">{order.shippingOption.replace("_", " ").toLowerCase()} · seller is preparing your order.</p>}
          {order.shipment?.proof && (
            <div className="mt-3 flex items-center gap-3">
              <a href={order.shipment.proof.photoUrl} target="_blank" rel="noreferrer"><Img src={order.shipment.proof.photoUrl} alt="Proof of delivery" className="size-16 rounded-lg" /></a>
              <p className="text-xs text-muted-foreground">Received by {order.shipment.proof.recipientName}</p>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-xl border bg-card">
        <header className="flex items-center gap-2 border-b px-4 py-3 text-sm font-medium"><Store className="size-4" /><Link href={`/store/${order.store.slug}`} className="hover:text-primary">{order.store.name}</Link></header>
        <ul className="divide-y">
          {order.items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 p-4 text-sm">
              <Link href={`/product/${i.product.slug}`}><Img src={i.imageUrl} alt="" className="size-16 rounded-lg" /></Link>
              <div className="min-w-0 flex-1">
                <Link href={`/product/${i.product.slug}`} className="line-clamp-1 hover:text-primary">{i.productName}</Link>
                <p className="text-xs text-muted-foreground">{i.variantName !== "Default" ? `${i.variantName} · ` : ""}x{i.quantity}</p>
                {i.review && <p className="text-xs text-success">Rated {i.review.rating}★</p>}
              </div>
              <span>{peso(i.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1 border-t p-4 text-sm">
          <div className="flex justify-between"><dt className="text-muted-foreground">Merchandise subtotal</dt><dd>{peso(order.subtotal)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Shipping fee</dt><dd>{peso(order.shippingFee)}</dd></div>
          {order.discount > 0 && <div className="flex justify-between text-success"><dt>Store discounts{order.storeVoucher ? ` (${order.storeVoucher.code})` : ""}</dt><dd>−{peso(order.discount)}</dd></div>}
          {order.platformDiscount > 0 && <div className="flex justify-between text-success"><dt>Platform voucher</dt><dd>−{peso(order.platformDiscount)}</dd></div>}
          {order.shippingDiscount > 0 && <div className="flex justify-between text-success"><dt>Shipping discount</dt><dd>−{peso(order.shippingDiscount)}</dd></div>}
          <div className="flex justify-between border-t pt-2 text-base font-semibold"><dt>Order total</dt><dd>{peso(order.total)}</dd></div>
          <div className="flex justify-between text-xs text-muted-foreground"><dt>Payment</dt><dd>{PAYMENT_METHOD_LABEL[order.checkout.paymentMethod]}{pay ? ` · ${pay.status.toLowerCase()}` : ""}</dd></div>
        </dl>
      </section>

      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold">Order history</h2>
        <ol className="space-y-3 border-l pl-4 text-sm">
          {[...(order.shipment?.events.map((e) => ({ at: e.createdAt, text: e.description + (e.location ? ` · ${e.location}` : "") })) ?? []),
            ...order.events.map((e) => ({ at: e.createdAt, text: ORDER_STATUS_LABEL[e.status] + (e.note ? ` — ${e.note}` : "") }))]
            .sort((a, b) => b.at.getTime() - a.at.getTime())
            .map((e, i) => (
              <li key={i} className="relative">
                <span className={cn("absolute top-1.5 -left-[21px] size-2.5 rounded-full", i === 0 ? "bg-primary" : "bg-muted-foreground/40")} />
                <p>{e.text}</p>
                <p className="text-xs text-muted-foreground">{format(e.at, "MMM d, yyyy h:mm a")}</p>
              </li>
            ))}
        </ol>
      </section>
    </div>
  );
}
