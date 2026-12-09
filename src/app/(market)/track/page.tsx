import type { Metadata } from "next";
import { Search, Truck } from "lucide-react";
import { io } from "next/cache";
import { trackByNumber } from "@/server/shipping/service";
import { rateLimit } from "@/server/rate-limit";
import { clientIp } from "@/server/auth/session";
import { headers } from "next/headers";
import { EmptyState, PageHeader } from "@/components/common/primitives";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Track a package" };

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ n?: string }> }) {
  await io();
  const { n } = await searchParams;
  const number = n?.trim().toUpperCase().slice(0, 40);
  let result: Awaited<ReturnType<typeof trackByNumber>> = null;
  let limited = false;
  if (number) {
    try {
      await rateLimit("track", clientIp(await headers()), 30, 600); // deter tracking-number enumeration
      result = await trackByNumber(number);
    } catch {
      limited = true;
    }
  }
  return (
    <div className="container-page max-w-2xl py-8">
      <PageHeader title="Track a package" description="Enter the tracking number from your order details or SMS." />
      <form method="get" className="mb-6 flex gap-2">
        <Input name="n" defaultValue={number} placeholder="e.g. PLK1A2B3C4D5" aria-label="Tracking number" required />
        <Button type="submit"><Search /> Track</Button>
      </form>
      {limited && <p className="text-sm text-sale">Too many lookups. Please try again in a few minutes.</p>}
      {number && !limited && !result && <EmptyState icon={Truck} title="Tracking number not found" description="Check the number and try again. New shipments may take a few minutes to appear." />}
      {result && (
        <div className="rounded-xl border bg-card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono font-semibold">{result.trackingNumber}</p>
              <p className="text-sm text-muted-foreground">{result.courierCode}{result.estimatedDelivery ? ` · ETA ${format(result.estimatedDelivery, "EEE, MMM d")}` : ""}</p>
            </div>
            <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-medium text-primary">{result.status.replaceAll("_", " ").toLowerCase()}</span>
          </div>
          {result.events.length === 0 ? <p className="text-sm text-muted-foreground">Waiting for the courier to pick up the parcel.</p> : (
            <ol className="space-y-4 border-l pl-5">
              {result.events.map((e, i) => (
                <li key={i} className="relative text-sm">
                  <span className={cn("absolute top-1 -left-[25px] size-3 rounded-full border-2 border-card", i === 0 ? "bg-primary" : "bg-muted-foreground/40")} />
                  <p className={i === 0 ? "font-medium" : ""}>{e.description}</p>
                  <p className="text-xs text-muted-foreground">{format(e.createdAt, "MMM d, yyyy h:mm a")}{e.location ? ` · ${e.location}` : ""}</p>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
