import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Users } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { db } from "@/server/db";
import { EmptyState, Img, PageHeader, StatusPill } from "@/components/common/primitives";
import { NewGroupBuyDialog } from "@/components/seller/promo-forms";
import { peso } from "@/lib/money";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Group buys" };

export default async function SellerGroupBuysPage() {
  await io();
  const ctx = await sellerPage("promotions", "/seller/group-buys");
  const [items, products] = await Promise.all([
    db.groupBuy.findMany({ where: { storeId: ctx.store.id }, orderBy: { createdAt: "desc" }, take: 50, include: { product: { select: { name: true, basePrice: true, images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } } }, _count: { select: { participants: true } } } }),
    db.product.findMany({ where: { storeId: ctx.store.id, status: "ACTIVE" }, select: { id: true, name: true, basePrice: true }, orderBy: { name: "asc" } }),
  ]);
  const dialog = ctx.store.status === "ACTIVE" ? <NewGroupBuyDialog products={products} /> : undefined;
  return (
    <div>
      <PageHeader title="Group buys" description="Offer a lower price when enough buyers join before the deadline." actions={dialog} />
      {items.length === 0 ? <EmptyState icon={Users} title="No group buys yet" action={dialog} /> : (
        <ul className="space-y-3">
          {items.map((g) => (
            <li key={g.id} className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4 text-sm">
              <Img src={g.product.images[0]?.url} alt="" className="size-14 rounded-lg" />
              <div className="min-w-0 flex-1">
                <Link href={`/group-buys/${g.id}`} target="_blank" className="font-medium hover:text-primary">{g.title}</Link>
                <p className="text-xs text-muted-foreground">{g.product.name} · {peso(g.groupPrice)} (was {peso(g.product.basePrice)})</p>
                <p className="text-xs">{g._count.participants}/{g.minParticipants} joined · deadline {format(g.deadline, "MMM d, h:mm a")}</p>
              </div>
              <StatusPill tone={g.status === "SUCCEEDED" ? "green" : g.status === "OPEN" ? "blue" : "gray"}>{g.status === "OPEN" ? "Open" : g.status === "SUCCEEDED" ? "Succeeded — orders created" : "Didn't reach goal"}</StatusPill>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
