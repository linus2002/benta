import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Bike, ChevronRight, MapPin, Store } from "lucide-react";
import { riderPage } from "@/server/rider/page";
import { riderCounts, type AddressSnapshot } from "@/server/rider/service";
import { riderAssignments, shipmentLabel } from "@/server/shipping/service";
import { EmptyState, StatusPill } from "@/components/common/primitives";
import { OfferActions } from "@/components/rider/rider-ui";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";

export const metadata: Metadata = { title: "Deliveries" };
const TABS = [["offers", "Offers"], ["active", "Active"], ["history", "History"]] as const;
type Tab = (typeof TABS)[number][0];

const area = (a: AddressSnapshot) => [a.barangay, a.city].filter(Boolean).join(", ") || a.address || "—";

export default async function RiderHome({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await io();
  const { user, profile } = await riderPage("/rider");
  const sp = await searchParams;
  const counts = await riderCounts(user.id);
  const tab: Tab = (TABS.find(([k]) => k === sp.tab)?.[0]) ?? (counts.active ? "active" : "offers");
  const items = await riderAssignments(user.id, tab);
  return (
    <div className="space-y-4">
      <nav className="grid grid-cols-3 rounded-lg border bg-background p-1 text-sm" aria-label="Delivery lists">
        {TABS.map(([k, label]) => {
          const n = k === "offers" ? counts.offers : k === "active" ? counts.active : 0;
          return <Link key={k} href={`/rider?tab=${k}`} aria-current={k === tab ? "page" : undefined} className={cn("rounded-md py-1.5 text-center", k === tab ? "bg-primary font-medium text-primary-foreground" : "text-muted-foreground")}>{label}{n ? ` (${n})` : ""}</Link>;
        })}
      </nav>
      {tab === "offers" && !profile.isOnline && <p className="rounded-lg bg-rating/15 px-3 py-2 text-sm text-amber-800">You&apos;re offline. Go online to get new delivery offers in {profile.serviceArea ?? "your area"}.</p>}
      {items.length === 0 ? (
        <EmptyState icon={Bike} title={tab === "offers" ? "No offers right now" : tab === "active" ? "No active deliveries" : "No past deliveries yet"} description={tab === "offers" ? "New pickups near you will appear here and in your notifications." : undefined} />
      ) : (
        <ul className="space-y-3">
          {items.map((a) => {
            const s = a.shipment;
            const pickup = s.pickupAddress as AddressSnapshot;
            const drop = s.dropoffAddress as AddressSnapshot;
            const cod = s.order.checkout.paymentMethod === "COD";
            return (
              <li key={a.id} className="rounded-xl border bg-card p-4 text-sm">
                <div className="mb-3 flex items-start justify-between gap-2">
                  <div><p className="font-semibold">{s.order.number}</p><p className="text-xs text-muted-foreground">{s.order._count.items} item(s) · {(s.weightGrams / 1000).toFixed(1)} kg · {formatDistanceToNow(a.offeredAt, { addSuffix: true })}</p></div>
                  <div className="text-right"><p className="font-semibold text-success">{peso(a.fee)}</p><p className="text-xs text-muted-foreground">your earning</p></div>
                </div>
                <div className="mb-3 space-y-1.5">
                  <p className="flex items-start gap-2"><Store className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> <span><span className="font-medium">{s.order.store.name}</span> · {area(pickup)}</span></p>
                  <p className="flex items-start gap-2"><MapPin className="mt-0.5 size-4 shrink-0 text-primary" /> {area(drop)}</p>
                </div>
                <div className="mb-3 flex flex-wrap gap-2">
                  {cod && <StatusPill tone="amber">Collect COD {peso(s.order.total)}</StatusPill>}
                  {tab !== "offers" && <StatusPill tone={a.status === "COMPLETED" ? "green" : a.status === "ACCEPTED" ? "blue" : "gray"}>{a.status === "ACCEPTED" ? shipmentLabel(s.status) : a.status.toLowerCase()}</StatusPill>}
                </div>
                {tab === "offers" ? <OfferActions id={a.id} /> : (
                  <Link href={`/rider/deliveries/${a.id}`} className="flex items-center justify-between rounded-lg border px-3 py-2 font-medium hover:bg-muted">{tab === "active" ? "Open delivery" : "View details"} <ChevronRight className="size-4" /></Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
