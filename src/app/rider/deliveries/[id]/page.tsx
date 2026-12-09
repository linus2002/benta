import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { ArrowLeft, MapPin, Navigation, Phone, Store } from "lucide-react";
import { riderPage } from "@/server/rider/page";
import { getAssignment, type AddressSnapshot } from "@/server/rider/service";
import { shipmentLabel } from "@/server/shipping/service";
import { StatusPill } from "@/components/common/primitives";
import { ProofOfDeliveryForm, StatusButtons } from "@/components/rider/rider-ui";
import { Button } from "@/components/ui/button";
import { directionsUrl, wazeUrl } from "@/lib/maps";
import { peso } from "@/lib/money";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Delivery" };

function PlaceCard({ icon: Icon, title, name, lines, phone, place }: { icon: React.ComponentType<{ className?: string }>; title: string; name: string; lines: string; phone?: string | null; place: { lat?: number | null; lng?: number | null; text: string } }) {
  return (
    <section className="rounded-xl border bg-card p-4 text-sm">
      <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase"><Icon className="size-3.5" /> {title}</p>
      <p className="font-medium">{name}</p>
      <p className="text-muted-foreground">{lines || "No address on file"}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" render={<a href={directionsUrl(place)} target="_blank" rel="noopener noreferrer" />}><Navigation /> Google Maps</Button>
        <Button size="sm" variant="outline" render={<a href={wazeUrl(place)} target="_blank" rel="noopener noreferrer" />}>Waze</Button>
        {phone && <Button size="sm" variant="outline" render={<a href={`tel:${phone}`} />}><Phone /> Call</Button>}
      </div>
    </section>
  );
}

export default async function DeliveryPage({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const { id } = await params;
  const { user } = await riderPage(`/rider/deliveries/${id}`);
  const a = await getAssignment(user.id, id);
  if (!a || a.status === "OFFERED") notFound();
  const s = a.shipment;
  const o = s.order;
  const pickup = s.pickupAddress as AddressSnapshot;
  const drop = s.dropoffAddress as AddressSnapshot;
  const dropText = [drop.line1, drop.line2, drop.barangay, drop.city, drop.province, drop.postalCode].filter(Boolean).join(", ");
  const pickupText = [pickup.address, pickup.city, pickup.province].filter(Boolean).join(", ");
  const cod = o.checkout.paymentMethod === "COD";
  const active = a.status === "ACCEPTED";
  return (
    <div className="space-y-4">
      <Link href="/rider?tab=active" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Deliveries</Link>
      <div className="flex items-start justify-between gap-2">
        <div><h1 className="text-xl font-semibold">{o.number}</h1><p className="text-sm text-muted-foreground">Tracking {s.trackingNumber} · {o.shippingOption.toLowerCase().replace("_", "-")}</p></div>
        <StatusPill tone={a.status === "COMPLETED" ? "green" : active ? "blue" : "gray"}>{active ? shipmentLabel(s.status) : a.status.toLowerCase()}</StatusPill>
      </div>
      {cod && <p className="rounded-lg bg-rating/15 px-3 py-2 text-sm font-medium text-amber-800">Collect cash on delivery: {peso(o.total)}</p>}
      {active && <StatusButtons id={a.id} shipmentStatus={s.status} />}
      <PlaceCard icon={Store} title="Pickup" name={o.store.name} lines={pickupText} phone={o.store.owner.phone} place={{ lat: pickup.lat, lng: pickup.lng, text: pickupText || o.store.name }} />
      <PlaceCard icon={MapPin} title="Drop-off" name={drop.recipient ?? "Recipient"} lines={dropText} phone={active ? drop.phone : null} place={{ lat: drop.lat, lng: drop.lng, text: dropText }} />
      {o.buyerNote && <p className="rounded-lg border bg-card px-3 py-2 text-sm"><span className="font-medium">Buyer note:</span> {o.buyerNote}</p>}
      <section className="rounded-xl border bg-card p-4 text-sm">
        <h2 className="mb-2 font-semibold">Parcel</h2>
        <ul className="space-y-1">{o.items.map((i) => <li key={i.id} className="flex justify-between gap-2"><span>{i.productName}{i.variantName && i.variantName !== "Default" ? ` · ${i.variantName}` : ""}</span><span className="text-muted-foreground">×{i.quantity}</span></li>)}</ul>
        <p className="mt-2 text-xs text-muted-foreground">{(s.weightGrams / 1000).toFixed(1)} kg · earning {peso(a.fee)}{s.attempts ? ` · ${s.attempts} failed attempt(s)` : ""}</p>
      </section>
      {active && ["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"].includes(s.status) && (
        <section className="rounded-xl border bg-card p-4"><h2 className="mb-3 text-sm font-semibold">Proof of delivery</h2><ProofOfDeliveryForm assignmentId={a.id} recipient={drop.recipient ?? ""} /></section>
      )}
      {s.proof && (
        <section className="rounded-xl border bg-card p-4 text-sm">
          <h2 className="mb-2 font-semibold">Proof of delivery</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.proof.photoUrl} alt="Parcel at drop-off" className="mb-2 max-h-64 rounded-lg object-cover" />
          <p>Received by {s.proof.recipientName} · {format(s.proof.createdAt, "MMM d, h:mm a")}</p>
          {s.proof.notes && <p className="text-muted-foreground">{s.proof.notes}</p>}
        </section>
      )}
      <section className="rounded-xl border bg-card p-4 text-sm">
        <h2 className="mb-2 font-semibold">History</h2>
        <ol className="space-y-2">{s.events.map((e) => <li key={e.id}><p>{e.description}</p><p className="text-xs text-muted-foreground">{format(e.createdAt, "MMM d, h:mm a")}{e.location ? ` · ${e.location}` : ""}</p></li>)}</ol>
      </section>
    </div>
  );
}
