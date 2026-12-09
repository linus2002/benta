import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { sellerPage } from "@/server/seller/page";
import { sellerAnalytics } from "@/server/seller/store";
import { EmptyState, PageHeader, StatCard } from "@/components/common/primitives";
import { DailyBars } from "@/components/seller/charts";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Analytics" };
const RANGES = [7, 30, 90] as const;

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await io();
  const ctx = await sellerPage("analytics", "/seller/analytics");
  const sp = await searchParams;
  const days = RANGES.find((r) => String(r) === sp.days) ?? 30;
  const a = await sellerAnalytics(ctx.store.id, days);
  const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" description="Paid orders only; refunded and cancelled orders are excluded from revenue." actions={
        <nav className="flex rounded-lg border p-0.5 text-sm" aria-label="Date range">
          {RANGES.map((r) => <Link key={r} href={`/seller/analytics?days=${r}`} className={cn("rounded-md px-3 py-1", r === days ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")} aria-current={r === days ? "page" : undefined}>{r} days</Link>)}
        </nav>
      } />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Revenue" value={peso(a.revenue)} />
        <StatCard label="Orders" value={a.orders.toLocaleString()} hint={`Avg. ${peso(a.aov)} per order`} />
        <StatCard label="Buyers" value={a.buyers.toLocaleString()} hint={`${a.repeatBuyers} bought more than once`} />
        <StatCard label="Cancellation rate" value={pct(a.cancelRate)} tone={a.cancelRate > 0.1 ? "warn" : "default"} hint={`${a.totalViews.toLocaleString()} product views (all time)`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-4"><h2 className="mb-3 text-sm font-semibold">Revenue per day</h2><DailyBars data={a.series.map((d) => ({ day: d.day, value: d.revenue }))} kind="money" label="Revenue" /></section>
        <section className="rounded-xl border bg-card p-4"><h2 className="mb-3 text-sm font-semibold">Orders per day</h2><DailyBars data={a.series.map((d) => ({ day: d.day, value: d.orders }))} kind="count" label="Orders" /></section>
      </div>
      <section className="rounded-xl border bg-card">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">Top products</h2>
        {a.top.length === 0 ? <EmptyState title="No sales in this period" className="border-0" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground"><tr><th className="p-3">#</th><th className="p-3">Product</th><th className="p-3 text-right">Units</th><th className="p-3 text-right">Revenue</th><th className="p-3 text-right">Share</th></tr></thead>
              <tbody className="divide-y">
                {a.top.map((t, i) => (
                  <tr key={t.productId + t.name}>
                    <td className="p-3 text-muted-foreground">{i + 1}</td>
                    <td className="p-3"><Link href={`/seller/products/${t.productId}`} className="hover:underline">{t.name}</Link></td>
                    <td className="p-3 text-right tabular-nums">{t.units}</td>
                    <td className="p-3 text-right tabular-nums">{peso(t.revenue)}</td>
                    <td className="p-3 text-right tabular-nums text-muted-foreground">{a.revenue ? pct(t.revenue / a.revenue) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
