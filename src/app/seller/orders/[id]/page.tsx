import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { ExternalLink, MapPin, MessageCircle, Printer, Truck, User } from "lucide-react";
import { courierAutoBooks, courierMode } from "@/lib/integrations/couriers";
import { sellerPage } from "@/server/seller/page";
import { getStoreOrder } from "@/server/orders/service";
import { ORDER_STATUS_LABEL } from "@/server/orders/state";
import { PAYMENT_METHOD_LABEL } from "@/lib/integrations/payments/types";
import { Img, KeyValue, PageHeader, StatusPill, orderTone } from "@/components/common/primitives";
import { PrintButton } from "@/components/common/print-button";
import { ArrangeShipment, ConfirmReturnReceived, HandToCourier, RespondReturn, SellerCancel } from "@/components/seller/order-actions";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Order" };

type Addr = { recipient: string; phone: string; line1: string; line2?: string | null; barangay: string; city: string; province: string; postalCode: string };

export default async function SellerOrderPage({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const { id } = await params;
  const ctx = await sellerPage("orders", `/seller/orders/${id}`);
  const o = await getStoreOrder(ctx.store.id, id);
  if (!o) notFound();
  const addr = o.checkout.shippingAddress as unknown as Addr;
  const s = o.status;
  const rr = o.returnRequest;
  const rider = o.shipment?.assignments[0]?.rider;
  const net = o.subtotal - o.discount;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Order ${o.number}`}
        description={`Placed ${format(o.createdAt, "MMM d, yyyy h:mm a")}${o.paidAt ? ` · paid ${format(o.paidAt, "MMM d h:mm a")}` : ""}`}
        back={{ href: "/seller/orders", label: "Orders" }}
        actions={<StatusPill tone={orderTone(s)}>{ORDER_STATUS_LABEL[s]}</StatusPill>}
      />

      <div className="flex flex-wrap gap-2 print:hidden">
        {s === "TO_PROCESS" && <ArrangeShipment orderId={o.id} courier={o.courierCode} integrated={courierAutoBooks(o.courierCode)} sandbox={courierMode(o.courierCode) === "sandbox"} />}
        {s === "READY_TO_SHIP" && o.courierCode !== "INHOUSE" && !o.shipment?.autoBooked && <HandToCourier orderId={o.id} courier={o.courierCode} />}
        {o.shipment && ["READY_TO_SHIP", "SHIPPED", "FAILED_DELIVERY"].includes(s) && (
          <Link href={`/seller/orders/waybills?ids=${o.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm hover:bg-muted"><Printer className="size-4" /> Print waybill</Link>
        )}
        {o.shipment?.labelUrl && <a href={o.shipment.labelUrl} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm hover:bg-muted"><ExternalLink className="size-4" /> Courier tracking</a>}
        {["TO_PROCESS", "READY_TO_SHIP"].includes(s) && <SellerCancel orderId={o.id} />}
        {rr?.status === "REQUESTED" && <RespondReturn orderId={o.id} />}
        {rr && ["APPROVED", "ITEM_SHIPPED"].includes(rr.status) && <ConfirmReturnReceived orderId={o.id} amount={peso(rr.refundAmount)} />}
        {["READY_TO_SHIP", "SHIPPED"].includes(s) && <PrintButton label="Print packing slip" />}
        <Link href={`/seller/messages?buyer=${o.buyer.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm hover:bg-muted"><MessageCircle className="size-4" /> Chat with buyer</Link>
      </div>

      {s === "READY_TO_SHIP" && o.shipment?.autoBooked && (
        <p className="rounded-xl border bg-primary/5 p-3 text-sm">
          Booked with {o.courierCode}. Print the waybill and stick it on the parcel. Tracking updates arrive automatically.
          {o.shipment.trackingNumber.startsWith("SBX-") && <span className="mt-1 block font-medium text-amber-700">Sandbox courier (development only): the parcel moves to delivered in about 8 minutes. No real pickup happens.</span>}
        </p>
      )}
      {s === "READY_TO_SHIP" && o.courierCode === "INHOUSE" && (
        <p className="rounded-xl border bg-primary/5 p-3 text-sm">Waiting for a Palengke rider to accept and pick up this parcel. Keep it packed with the order number visible.</p>
      )}
      {o.riskLevel !== "LOW" && o.riskDecision !== "CLEARED" && ["TO_PROCESS", "READY_TO_SHIP"].includes(s) && o.checkout.paymentMethod === "COD" && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <p className="font-medium">{o.riskLevel === "HIGH" ? "High-risk" : "Unusual"} COD order: call the buyer to confirm before shipping.</p>
          <ul className="mt-1 list-disc pl-5 text-xs">{(o.riskReasons as { label: string }[]).slice(0, 4).map((r) => <li key={r.label}>{r.label}</li>)}</ul>
          <p className="mt-1 text-xs">Palengke&apos;s team reviews these too. If the buyer can&apos;t be reached, you can cancel with the reason &quot;Suspected fraudulent order&quot;.</p>
        </div>
      )}
      {o.cancelReason && <p className="rounded-xl bg-sale/5 p-3 text-sm text-sale">Cancelled{o.cancelledBy ? ` by ${o.cancelledBy.toLowerCase()}` : ""}: {o.cancelReason}</p>}
      {rr && (
        <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
          <p className="font-medium">Return request · <span className="font-normal">{rr.status.replaceAll("_", " ").toLowerCase()}</span> · refund {peso(rr.refundAmount)}</p>
          <p>{rr.reason}{rr.details ? ` — ${rr.details}` : ""}</p>
          {rr.evidence.length > 0 && <div className="flex gap-2">{rr.evidence.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><Img src={u} alt="Return evidence" className="size-16 rounded-lg" /></a>)}</div>}
          {rr.sellerNote && <p className="text-muted-foreground">Your note: {rr.sellerNote}</p>}
        </section>
      )}
      {o.disputes.length > 0 && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Buyer opened a dispute ({o.disputes[0].status.replace("_", " ").toLowerCase()}): {o.disputes[0].reason}. Palengke support will contact you.</p>}

      <div className="grid gap-4 md:grid-cols-3">
        <section className="rounded-xl border bg-card p-4 text-sm">
          <h2 className="mb-2 flex items-center gap-2 font-semibold"><User className="size-4 text-primary" /> Buyer</h2>
          <p>{o.buyer.name}</p>
          {o.buyerNote && <p className="mt-2 rounded bg-muted p-2 text-xs">Note: {o.buyerNote}</p>}
        </section>
        <section className="rounded-xl border bg-card p-4 text-sm">
          <h2 className="mb-2 flex items-center gap-2 font-semibold"><MapPin className="size-4 text-primary" /> Ship to</h2>
          <p>{addr.recipient} · {addr.phone}</p>
          <p className="text-muted-foreground">{[addr.line1, addr.line2, addr.barangay, addr.city, addr.province, addr.postalCode].filter(Boolean).join(", ")}</p>
        </section>
        <section className="rounded-xl border bg-card p-4 text-sm">
          <h2 className="mb-2 flex items-center gap-2 font-semibold"><Truck className="size-4 text-primary" /> Shipping</h2>
          <KeyValue items={[
            ["Option", o.shippingOption.replace("_", " ").toLowerCase()],
            ["Courier", o.courierCode],
            ...(o.shipment ? [["Tracking", <span key="t" className="font-mono">{o.shipment.trackingNumber}</span>] as [string, React.ReactNode], ["Status", o.shipment.status.replaceAll("_", " ").toLowerCase()] as [string, string]] : []),
            ...(rider ? [["Rider", rider.user.name] as [string, string]] : []),
          ]} />
        </section>
      </div>

      <section className="rounded-xl border bg-card">
        <ul className="divide-y">
          {o.items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 p-4 text-sm">
              <Img src={i.imageUrl} alt="" className="size-14 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-1">{i.productName}</p>
                <p className="text-xs text-muted-foreground">{i.variantName !== "Default" ? `${i.variantName} · ` : ""}{peso(i.unitPrice)} × {i.quantity}</p>
              </div>
              <span>{peso(i.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1 border-t p-4 text-sm">
          <div className="flex justify-between"><dt className="text-muted-foreground">Merchandise subtotal</dt><dd>{peso(o.subtotal)}</dd></div>
          {o.discount > 0 && <div className="flex justify-between"><dt className="text-muted-foreground">Store-funded discounts{o.storeVoucher ? ` (${o.storeVoucher.code})` : ""}</dt><dd>−{peso(o.discount)}</dd></div>}
          <div className="flex justify-between"><dt className="text-muted-foreground">Shipping fee (paid by buyer)</dt><dd>{peso(o.shippingFee)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Buyer paid</dt><dd>{peso(o.total)} · {PAYMENT_METHOD_LABEL[o.checkout.paymentMethod]}</dd></div>
          <div className="flex justify-between border-t pt-2 font-semibold">
            <dt>Your earnings{o.commission ? "" : " (before platform fee)"}</dt>
            <dd>{peso(net - o.commission)}</dd>
          </div>
          {o.commission > 0 && <p className="text-right text-xs text-muted-foreground">after platform fee of {peso(o.commission)}</p>}
          {!o.completedAt && <p className="text-xs text-muted-foreground">Earnings are credited to your balance when the order is completed.</p>}
        </dl>
      </section>

      <section className="rounded-xl border bg-card p-4 print:hidden">
        <h2 className="mb-3 text-sm font-semibold">History</h2>
        <ol className="space-y-3 border-l pl-4 text-sm">
          {[...(o.shipment?.events.map((e) => ({ at: e.createdAt, text: e.description + (e.location ? ` · ${e.location}` : "") })) ?? []),
            ...o.events.map((e) => ({ at: e.createdAt, text: ORDER_STATUS_LABEL[e.status] + (e.note ? ` — ${e.note}` : "") }))]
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
