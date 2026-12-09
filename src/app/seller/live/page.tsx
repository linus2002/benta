import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Radio } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { db } from "@/server/db";
import { EmptyState, Img, PageHeader, StatusPill } from "@/components/common/primitives";
import { ScheduleLiveDialog } from "@/components/seller/live-forms";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Live" };

export default async function SellerLivePage() {
  await io();
  const ctx = await sellerPage("live", "/seller/live");
  const [items, products] = await Promise.all([
    db.livestream.findMany({ where: { storeId: ctx.store.id }, orderBy: { scheduledAt: "desc" }, take: 50, include: { _count: { select: { products: true, comments: true } } } }),
    db.product.findMany({ where: { storeId: ctx.store.id, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const dialog = ctx.store.status === "ACTIVE" ? <ScheduleLiveDialog products={products} /> : undefined;
  return (
    <div>
      <PageHeader title="Live selling" description="Schedule a stream, go live from OBS or your provider's app, then pin products and drop vouchers here." actions={dialog} />
      {items.length === 0 ? <EmptyState icon={Radio} title="No livestreams yet" action={dialog} /> : (
        <ul className="space-y-3">
          {items.map((l) => (
            <li key={l.id}>
              <Link href={`/seller/live/${l.id}`} className="flex items-center gap-4 rounded-xl border bg-card p-4 text-sm hover:border-primary">
                <Img src={l.coverUrl} alt="" className="size-16 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{l.title}</p>
                  <p className="text-xs text-muted-foreground">{format(l.scheduledAt, "EEE, MMM d · h:mm a")} · {l._count.products} products · {l._count.comments} comments{l.peakViewers ? ` · peak ${l.peakViewers} viewers` : ""}</p>
                </div>
                <StatusPill tone={l.status === "LIVE" ? "red" : l.status === "SCHEDULED" ? "blue" : "gray"}>{l.status.toLowerCase()}</StatusPill>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
