import type { Metadata } from "next";
import Link from "next/link";
import { TrendingDown } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { listPriceWatches } from "@/server/engagement/service";
import { EmptyState, Img, PageHeader } from "@/components/common/primitives";
import { UnwatchButton } from "@/components/account/account-buttons";
import { peso } from "@/lib/money";

export const metadata: Metadata = { title: "Price alerts" };

/** Tiny inline SVG sparkline of the price history (no client JS). */
function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return <span className="text-xs text-muted-foreground">No price changes yet</span>;
  const w = 120, h = 32, min = Math.min(...points), max = Math.max(...points), span = max - min || 1;
  const d = points.map((p, i) => `${(i / (points.length - 1)) * w},${h - ((p - min) / span) * (h - 4) - 2}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="Price history" role="img">
      <polyline points={d} fill="none" stroke="currentColor" strokeWidth="1.5" className="text-primary" />
    </svg>
  );
}

export default async function PriceAlertsPage() {
  const user = await requireUserPage("/account/price-alerts");
  const watches = await listPriceWatches(user.id);
  return (
    <div>
      <PageHeader title="Price alerts" description="We check prices daily and notify you when they drop." />
      {watches.length === 0 ? (
        <EmptyState icon={TrendingDown} title="No price alerts" description="Open a product and tap “Price alert” to track it." />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {watches.map((w) => {
            const now = w.card.flash?.price ?? w.card.price;
            const lowest = Math.min(...w.history.map((h) => h.price), now);
            return (
              <li key={w.id} className="flex flex-wrap items-center gap-4 p-4 text-sm">
                <Link href={`/product/${w.card.slug}`} className="flex min-w-0 flex-1 items-center gap-3 hover:text-primary">
                  <Img src={w.card.image} alt="" className="size-14 rounded-lg" />
                  <span className="min-w-0">
                    <span className="line-clamp-1">{w.card.name}</span>
                    <span className="text-xs text-muted-foreground">Now {peso(now)} · lowest {peso(lowest)}{w.targetPrice ? ` · target ${peso(w.targetPrice)}` : " · any drop"}</span>
                  </span>
                </Link>
                <Sparkline points={[...w.history.map((h) => h.price), now]} />
                {w.targetPrice && now <= w.targetPrice && <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs text-success">Target reached</span>}
                <UnwatchButton productId={w.productId} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
