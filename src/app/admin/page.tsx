import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { requireUserPage, hasAdminPermission } from "@/server/auth/guards";
import { adminDashboard } from "@/server/admin/platform";
import { PageHeader, StatCard } from "@/components/common/primitives";
import { DailyBars } from "@/components/seller/charts";
import { ADMIN_LINKS } from "@/components/admin/admin-nav";
import { peso } from "@/lib/money";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminHome() {
  await io();
  const user = await requireUserPage("/admin");
  if (!user.roles.includes("ADMIN")) return null; // layout shows the "admins only" panel
  if (!hasAdminPermission(user, "dashboard.view")) {
    const first = ADMIN_LINKS.find((l) => l.href !== "/admin" && hasAdminPermission(user, l.perm));
    redirect(first?.href ?? "/admin/forbidden");
  }
  const d = await adminDashboard();
  const q = d.queues;
  const queue: [string, number, string][] = [
    ["Stores to verify", q.stores, "/admin/sellers?status=PENDING"], ["Rider applications", q.riders, "/admin/riders"],
    ["Products to review", q.products, "/admin/products?status=PENDING_REVIEW"], ["Open disputes", q.disputes, "/admin/disputes"],
    ["Open reports", q.reports, "/admin/reports"], ["Payouts to process", q.payouts, "/admin/payouts?status=REQUESTED"],
    ["Refunds needing action", q.refunds, "/admin/refunds?status=FAILED"], ["Flagged reviews", q.flaggedReviews, "/admin/moderation"],
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Overview" description="Last 30 days, Asia/Manila time. GMV counts paid and in-progress orders." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="GMV (30d)" value={peso(d.gmv)} hint={`${d.orders.toLocaleString()} orders`} />
        <StatCard label="Commission earned (30d)" value={peso(d.commission)} hint="On completed orders" />
        <StatCard label="Users" value={d.users.toLocaleString()} hint={`+${d.newUsers} this week`} />
        <StatCard label="Active stores" value={d.stores.toLocaleString()} hint={`${peso(d.payoutsDue)} in pending payouts`} />
      </div>
      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold">Work queue</h2>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {queue.map(([label, n, href]) => (
            <li key={href}><Link href={href} className="flex items-center justify-between rounded-lg border px-3 py-2.5 text-sm hover:border-primary"><span>{label}</span><span className={n ? "font-semibold text-sale" : "text-muted-foreground"}>{n}</span></Link></li>
          ))}
        </ul>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-4"><h2 className="mb-3 text-sm font-semibold">GMV per day</h2><DailyBars data={d.series.map((x) => ({ day: x.day, value: x.gmv }))} kind="money" label="GMV" /></section>
        <section className="rounded-xl border bg-card p-4"><h2 className="mb-3 text-sm font-semibold">Orders per day</h2><DailyBars data={d.series.map((x) => ({ day: x.day, value: x.orders }))} kind="count" label="Orders" /></section>
      </div>
    </div>
  );
}
