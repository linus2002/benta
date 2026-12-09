import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard, Package, Star, Truck } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { buyerOrderCounts, listBuyerOrders } from "@/server/orders/service";
import { getRecentlyViewed } from "@/server/catalog/service";
import { db } from "@/server/db";
import { PageHeader, SectionHeader, StatusPill, orderTone, Img } from "@/components/common/primitives";
import { ProductRail } from "@/components/product/product-card";
import { ORDER_STATUS_LABEL } from "@/server/orders/state";
import { peso } from "@/lib/money";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUserPage("/account");
  const [counts, recent, viewed, loyalty, vouchers] = await Promise.all([
    buyerOrderCounts(user.id),
    listBuyerOrders(user.id, "all", 1),
    getRecentlyViewed(user.id, 12),
    db.loyaltyAccount.findMany({ where: { userId: user.id }, orderBy: { points: "desc" }, take: 3, include: { store: { select: { name: true } } } }),
    db.voucherClaim.count({ where: { userId: user.id, voucher: { isActive: true, endsAt: { gt: new Date() } } } }),
  ]);
  const tiles = [
    { label: "To pay", n: counts.to_pay, href: "/account/orders?tab=to_pay", icon: CreditCard },
    { label: "To ship", n: counts.to_ship, href: "/account/orders?tab=to_ship", icon: Package },
    { label: "To receive", n: counts.to_receive, href: "/account/orders?tab=to_receive", icon: Truck },
    { label: "To review", n: counts.to_review, href: "/account/reviews", icon: Star },
  ];
  return (
    <div className="space-y-8">
      <PageHeader title={`Hi, ${user.name.split(" ")[0]}!`} description="Here's what's happening with your orders." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="relative flex flex-col items-center gap-2 rounded-xl border bg-card p-4 text-sm hover:border-primary">
            <t.icon className="size-6 text-primary" />
            {t.label}
            {t.n > 0 && <span className="absolute top-2 right-2 rounded-full bg-sale px-1.5 text-xs font-semibold text-white">{t.n}</span>}
          </Link>
        ))}
      </div>

      <section>
        <SectionHeader title="Recent orders" href="/account/orders" />
        {recent.items.length === 0 ? (
          <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">No orders yet. <Link href="/" className="text-primary underline">Start shopping</Link></p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {recent.items.slice(0, 4).map((o) => (
              <li key={o.id}>
                <Link href={`/account/orders/${o.id}`} className="flex items-center gap-3 p-3 hover:bg-muted/50">
                  <Img src={o.items[0]?.imageUrl} alt="" className="size-12 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{o.items[0]?.productName}{o._count.items > 1 ? ` +${o._count.items - 1} more` : ""}</p>
                    <p className="text-xs text-muted-foreground">{o.store.name} · {o.number}</p>
                  </div>
                  <div className="text-right">
                    <StatusPill tone={orderTone(o.status)}>{ORDER_STATUS_LABEL[o.status]}</StatusPill>
                    <p className="mt-1 text-sm font-medium">{peso(o.total)}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <Link href="/account/vouchers" className="rounded-xl border bg-card p-4 hover:border-primary">
          <p className="text-sm text-muted-foreground">Vouchers in wallet</p>
          <p className="text-2xl font-semibold">{vouchers}</p>
        </Link>
        <Link href="/account/loyalty" className="rounded-xl border bg-card p-4 hover:border-primary">
          <p className="text-sm text-muted-foreground">Loyalty</p>
          {loyalty.length ? (
            <p className="text-sm">{loyalty.map((l) => `${l.store.name}: ${l.points} pts (${l.tier})`).join(" · ")}</p>
          ) : <p className="text-sm">Earn points with every completed order.</p>}
        </Link>
      </div>

      {viewed.length > 0 && (
        <section>
          <SectionHeader title="Recently viewed" />
          <ProductRail items={viewed} />
        </section>
      )}
    </div>
  );
}
