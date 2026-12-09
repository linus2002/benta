import Link from "next/link";
import { io } from "next/cache";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Boxes, CircleHelp, MessageCircle, Package, RotateCcw, ShoppingBag, Star, Truck, Users } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { storeCan } from "@/server/auth/guards";
import { sellerDashboard } from "@/server/seller/store";
import { STORE_PERMISSIONS } from "@/config/site";
import { PageHeader, StatCard } from "@/components/common/primitives";
import { DailyBars } from "@/components/seller/charts";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";

function Delta({ now, prev }: { now: number; prev: number }) {
  if (!prev) return <span className="text-xs text-muted-foreground">vs. previous 7 days: —</span>;
  const pct = Math.round(((now - prev) / prev) * 100);
  const up = pct >= 0;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs", up ? "text-success" : "text-sale")}>
      {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}{Math.abs(pct)}% vs. previous 7 days
    </span>
  );
}

export default async function SellerDashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  await io();
  const ctx = await sellerPage();
  const { denied } = await searchParams;
  const d = await sellerDashboard(ctx.store.id);
  const canMoney = storeCan(ctx, "analytics");
  const todo = [
    { label: "To process", value: d.todo.toProcess, href: "/seller/orders?tab=to_process", icon: ShoppingBag, perm: "orders" as const },
    { label: "Ready to ship", value: d.todo.readyToShip, href: "/seller/orders?tab=ready", icon: Truck, perm: "orders" as const },
    { label: "Return requests", value: d.todo.returns, href: "/seller/orders?tab=returns", icon: RotateCcw, perm: "orders" as const },
    { label: "Awaiting reply", value: d.todo.unreadChats, href: "/seller/messages", icon: MessageCircle, perm: "chat" as const },
    { label: "Unanswered questions", value: d.todo.unanswered, href: "/seller/questions", icon: CircleHelp, perm: "chat" as const },
    { label: "Low stock variants", value: d.todo.lowStock, href: "/seller/inventory?filter=low", icon: Boxes, perm: "products" as const },
    { label: "Products in review", value: d.todo.pendingReview, href: "/seller/products?status=pending_review", icon: Package, perm: "products" as const },
    { label: "Rejected products", value: d.todo.rejected, href: "/seller/products?status=rejected", icon: AlertTriangle, perm: "products" as const },
  ].filter((t) => storeCan(ctx, t.perm));

  return (
    <div className="space-y-6">
      <PageHeader title={`Hi, ${ctx.user.name.split(" ")[0]}`} description={`Here's how ${ctx.store.name} is doing.`} />
      {denied && (
        <p className="rounded-lg border border-sale/30 bg-sale/5 px-4 py-2 text-sm text-sale">
          Your staff role doesn&apos;t include “{STORE_PERMISSIONS[denied as keyof typeof STORE_PERMISSIONS] ?? denied}”. Ask the store owner for access.
        </p>
      )}

      <section aria-labelledby="todo">
        <h2 id="todo" className="mb-2 text-sm font-semibold">To do</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {todo.map((t) => (
            <Link key={t.label} href={t.href} className="rounded-xl border bg-card p-4 transition hover:border-primary">
              <t.icon className={cn("mb-2 size-4", t.value ? "text-primary" : "text-muted-foreground")} />
              <p className="text-2xl font-semibold">{t.value}</p>
              <p className="text-xs text-muted-foreground">{t.label}</p>
            </Link>
          ))}
        </div>
      </section>

      {canMoney && (
        <section className="grid gap-3 md:grid-cols-4">
          <StatCard label="Sales (7 days)" value={peso(d.last7.revenue)} hint={<Delta now={d.last7.revenue} prev={d.prev7.revenue} />} />
          <StatCard label="Orders (7 days)" value={d.last7.orders} hint={<Delta now={d.last7.orders} prev={d.prev7.orders} />} />
          <StatCard label="Store rating" value={d.store.ratingCount ? d.store.rating.toFixed(1) : "—"} hint={`${d.store.ratingCount} ratings`} icon={Star} />
          <StatCard label="Followers" value={d.store.followerCount.toLocaleString("en-PH")} hint={`Chat response rate ${Math.round(d.store.responseRate * 100)}%`} icon={Users} />
        </section>
      )}

      {canMoney && (
        <section className="rounded-xl border bg-card p-4">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold">Sales, last 30 days</h2>
            <Link href="/seller/analytics" className="text-xs text-primary hover:underline">Full analytics</Link>
          </div>
          {d.series.some((x) => x.revenue) ? (
            <DailyBars data={d.series.map((x) => ({ day: x.day, value: x.revenue }))} kind="money" label="Sales" />
          ) : (
            <p className="py-16 text-center text-sm text-muted-foreground">No sales yet in the last 30 days.</p>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Merchandise value of paid and COD orders (excludes shipping, cancelled and refunded orders).</p>
        </section>
      )}
    </div>
  );
}
