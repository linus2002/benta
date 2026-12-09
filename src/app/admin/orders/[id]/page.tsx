import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { requireAdminPage, hasAdminPermission } from "@/server/auth/guards";
import { getOrderAdmin } from "@/server/admin/ops";
import { KeyValue, PageHeader, StatusPill, orderTone } from "@/components/common/primitives";
import { ReasonButton } from "@/components/admin/admin-ui";
import { DisputeForm, RefundForm } from "@/components/admin/forms";
import { adminCancelOrderAction } from "@/server/actions/admin";
import { peso } from "@/lib/money";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Order" };
const CANCELLABLE = ["PENDING_PAYMENT", "TO_PROCESS", "READY_TO_SHIP", "FAILED_DELIVERY"];
const REFUNDABLE = ["DELIVERED", "COMPLETED", "RETURN_REQUESTED", "RETURNED", "FAILED_DELIVERY", "SHIPPED"];

export default async function OrderAdmin({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const me = await requireAdminPage("orders.manage");
  const { id } = await params;
  const o = await getOrderAdmin(id);
  if (!o) notFound();
  const addr = (o.checkout.shippingAddress ?? {}) as Record<string, string | null>;
  const refunded = o.refunds.filter((r) => r.status !== "FAILED").reduce((a, r) => a + r.amount, 0);
  const openDispute = o.disputes.find((d) => d.status === "OPEN" || d.status === "UNDER_REVIEW");
  const pay = o.checkout.payment;
  return (
    <div className="space-y-4">
      <PageHeader title={`Order ${o.number}`} description={`Placed ${format(o.createdAt, "MMM d, yyyy h:mm a")}`} back={{ href: "/admin/orders", label: "Orders" }} actions={
        <>
          <StatusPill tone={orderTone(o.status)}>{o.status.toLowerCase().replaceAll("_", " ")}</StatusPill>
          {CANCELLABLE.includes(o.status) && <ReasonButton variant="destructive" label="Cancel order" title="Cancel this order?" description="Stock is released and paid orders are refunded in full. Buyer and seller are notified." confirmLabel="Cancel order" action={adminCancelOrderAction.bind(null, o.id)} presets={["Suspected fraud", "Seller can't fulfil", "Buyer request via support", "Payment issue"]} />}
        </>
      } />
      {openDispute && hasAdminPermission(me, "disputes.manage") && (
        <section id="dispute" className="rounded-xl border-2 border-sale/40 bg-card p-4">
          <h2 className="text-sm font-semibold">Open dispute · {openDispute.status.toLowerCase().replace("_", " ")}</h2>
          <p className="mt-1 text-sm"><span className="font-medium">{openDispute.reason}:</span> {openDispute.details}</p>
          <p className="mb-3 text-xs text-muted-foreground">Opened {format(openDispute.createdAt, "MMM d, h:mm a")}</p>
          <DisputeForm disputeId={openDispute.id} status={openDispute.status} maxRefund={o.total - refunded} />
        </section>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <section className="rounded-xl border bg-card">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">Items</h2>
            <ul className="divide-y text-sm">{o.items.map((i) => <li key={i.id} className="flex justify-between gap-2 px-4 py-2"><span>{i.productName}{i.variantName && i.variantName !== "Default" ? ` · ${i.variantName}` : ""} ×{i.quantity}</span><span className="tabular-nums">{peso(i.lineTotal)}</span></li>)}</ul>
            <div className="border-t px-4 py-3"><KeyValue items={[
              ["Subtotal", peso(o.subtotal)], ["Shipping", peso(o.shippingFee)], ["Store discount", `−${peso(o.discount)}`], ["Platform discount", `−${peso(o.platformDiscount + o.shippingDiscount)}`],
              ["Total", <b key="t">{peso(o.total)}</b>], ["Commission", peso(o.commission)], ["Refunded", peso(refunded)],
            ]} /></div>
          </section>
          {o.returnRequest && (
            <section className="rounded-xl border bg-card p-4 text-sm">
              <h2 className="mb-2 font-semibold">Return request · {o.returnRequest.status.toLowerCase().replace("_", " ")}</h2>
              <p><span className="font-medium">{o.returnRequest.reason}</span>{o.returnRequest.details ? ` — ${o.returnRequest.details}` : ""}</p>
              <p className="text-muted-foreground">Refund amount {peso(o.returnRequest.refundAmount)}{o.returnRequest.sellerNote ? ` · seller: ${o.returnRequest.sellerNote}` : ""}</p>
              {o.returnRequest.evidence.length > 0 && <div className="mt-2 flex gap-2">{o.returnRequest.evidence.map((u) => <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="text-xs text-primary underline">evidence</a>)}</div>}
            </section>
          )}
          <section className="rounded-xl border bg-card p-4 text-sm">
            <h2 className="mb-2 font-semibold">Timeline</h2>
            <ol className="space-y-2">{o.events.map((e) => <li key={e.id}><p>{e.status.toLowerCase().replaceAll("_", " ")}{e.note ? ` — ${e.note}` : ""}</p><p className="text-xs text-muted-foreground">{format(e.createdAt, "MMM d, h:mm a")}</p></li>)}</ol>
          </section>
          {o.shipment && (
            <section className="rounded-xl border bg-card p-4 text-sm">
              <h2 className="mb-2 font-semibold">Shipment {o.shipment.trackingNumber} · {o.shipment.courierCode}</h2>
              {o.shipment.assignments.filter((a) => a.status === "ACCEPTED" || a.status === "COMPLETED").map((a) => <p key={a.id} className="text-muted-foreground">Rider: {a.rider.user.name} ({a.status.toLowerCase()})</p>)}
              <ol className="mt-2 space-y-1">{o.shipment.events.map((e) => <li key={e.id} className="text-xs">{format(e.createdAt, "MMM d, h:mm a")} — {e.description}</li>)}</ol>
              {o.shipment.proof && <p className="mt-2 text-xs">POD: received by {o.shipment.proof.recipientName} · <a href={o.shipment.proof.photoUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">photo</a></p>}
            </section>
          )}
        </div>
        <div className="space-y-4">
          <section className="rounded-xl border bg-card p-4">
            <KeyValue items={[
              ["Buyer", <Link key="b" href={`/admin/users/${o.buyer.id}`} className="hover:underline">{o.buyer.name}</Link>], ["Email", o.buyer.email], ["Phone", o.buyer.phone ?? addr.phone ?? "—"],
              ["Store", <Link key="s" href={`/admin/sellers/${o.store.id}`} className="hover:underline">{o.store.name}</Link>],
              ["Ship to", [addr.recipient, addr.line1, addr.barangay, addr.city, addr.province].filter(Boolean).join(", ") || "—"],
              ["Shipping", `${o.shippingOption.toLowerCase()} · ${o.courierCode}`],
              ["Payment", pay ? `${o.checkout.paymentMethod} · ${pay.provider} · ${pay.status.toLowerCase().replace("_", " ")}` : o.checkout.paymentMethod],
              ["Paid", pay?.paidAt ? format(pay.paidAt, "MMM d, h:mm a") : "—"],
              ...(o.cancelReason ? [["Cancel reason", `${o.cancelReason} (${o.cancelledBy?.toLowerCase()})`] as [string, string]] : []),
            ]} />
          </section>
          {REFUNDABLE.includes(o.status) && o.total - refunded > 0 && hasAdminPermission(me, "finance.refunds") && (
            <section className="rounded-xl border bg-card p-4"><h2 className="mb-3 text-sm font-semibold">Refund</h2><RefundForm orderId={o.id} max={o.total - refunded} /></section>
          )}
          {o.refunds.length > 0 && (
            <section className="rounded-xl border bg-card p-4 text-sm">
              <h2 className="mb-2 font-semibold">Refunds</h2>
              <ul className="space-y-1">{o.refunds.map((r) => <li key={r.id} className="flex justify-between gap-2"><span>{peso(r.amount)} <span className="text-xs text-muted-foreground">{r.reason}</span></span><StatusPill tone={r.status === "COMPLETED" ? "green" : r.status === "FAILED" ? "red" : "amber"}>{r.status.toLowerCase()}</StatusPill></li>)}</ul>
            </section>
          )}
          {o.ledgerEntries.length > 0 && (
            <section className="rounded-xl border bg-card p-4 text-sm">
              <h2 className="mb-2 font-semibold">Ledger</h2>
              <ul className="space-y-1 text-xs">{o.ledgerEntries.map((l) => <li key={l.id} className="flex justify-between"><span>{l.type.toLowerCase().replaceAll("_", " ")}</span><span className="tabular-nums">{peso(l.amount)}</span></li>)}</ul>
            </section>
          )}
          {o.disputes.filter((d) => d !== openDispute).map((d) => (
            <section key={d.id} className="rounded-xl border bg-card p-4 text-sm"><h2 className="font-semibold">Dispute · {d.status.toLowerCase().replace("_", " ")}</h2><p>{d.reason}</p>{d.resolution && <p className="text-muted-foreground">{d.resolution}</p>}</section>
          ))}
        </div>
      </div>
    </div>
  );
}
