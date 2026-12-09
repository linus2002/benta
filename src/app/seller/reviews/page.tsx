import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Star } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { db } from "@/server/db";
import { EmptyState, Img, PageHeader, PaginationLinks, StatCard, Stars } from "@/components/common/primitives";
import { ReplyForm } from "@/components/seller/reply-form";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import type { Prisma } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Reviews" };

export default async function SellerReviewsPage({ searchParams }: { searchParams: Promise<{ filter?: string; page?: string }> }) {
  await io();
  const ctx = await sellerPage("chat", "/seller/reviews");
  const sp = await searchParams;
  const filter = ["unreplied", "low", "all"].includes(sp.filter ?? "") ? sp.filter! : "all";
  const page = Math.max(1, Number(sp.page) || 1);
  const where: Prisma.ReviewWhereInput = { storeId: ctx.store.id, status: "PUBLISHED", ...(filter === "unreplied" ? { sellerReply: null } : filter === "low" ? { rating: { lte: 3 } } : {}) };
  const [items, total, dist] = await Promise.all([
    db.review.findMany({ where, orderBy: { createdAt: "desc" }, take: 15, skip: (page - 1) * 15, include: { user: { select: { name: true } }, product: { select: { name: true, slug: true, images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } } }, orderItem: { select: { variantName: true } } } }),
    db.review.count({ where }),
    db.review.groupBy({ by: ["rating"], where: { storeId: ctx.store.id, status: "PUBLISHED" }, _count: true }),
  ]);
  const count = dist.reduce((a, d) => a + d._count, 0);
  const avg = count ? dist.reduce((a, d) => a + d.rating * d._count, 0) / count : 0;
  const tabs = [["all", "All"], ["unreplied", "Needs reply"], ["low", "3★ and below"]] as const;
  return (
    <div>
      <PageHeader title="Reviews" description="Replies are public. Be helpful and polite — buyers read them before purchasing." />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label="Average rating" value={count ? avg.toFixed(2) : "—"} hint={`${count} reviews`} icon={Star} />
        <div className="rounded-xl border bg-card p-4 sm:col-span-2">
          {[5, 4, 3, 2, 1].map((r) => {
            const n = dist.find((d) => d.rating === r)?._count ?? 0;
            return (
              <div key={r} className="flex items-center gap-2 text-xs">
                <span className="w-6">{r}★</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-rating" style={{ width: `${count ? (n / count) * 100 : 0}%` }} /></div>
                <span className="w-8 text-right text-muted-foreground">{n}</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="mb-3 flex gap-1">
        {tabs.map(([k, l]) => <Link key={k} href={k === "all" ? "/seller/reviews" : `/seller/reviews?filter=${k}`} className={cn("rounded-full border px-3 py-1 text-sm", filter === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>{l}</Link>)}
      </div>
      {items.length === 0 ? <EmptyState icon={Star} title="No reviews here" /> : (
        <ul className="space-y-3">
          {items.map((r) => (
            <li key={r.id} className="space-y-2 rounded-xl border bg-card p-4">
              <Link href={`/product/${r.product.slug}`} target="_blank" className="flex items-center gap-2 text-xs text-muted-foreground hover:text-primary">
                <Img src={r.product.images[0]?.url} alt="" className="size-8 rounded" /> {r.product.name}{r.orderItem.variantName !== "Default" ? ` · ${r.orderItem.variantName}` : ""}
              </Link>
              <div className="flex items-center gap-2 text-sm"><Stars value={r.rating} /><span className="font-medium">{r.user.name}</span><span className="text-xs text-muted-foreground">{format(r.createdAt, "MMM d, yyyy")}</span></div>
              {r.body && <p className="text-sm whitespace-pre-line">{r.body}</p>}
              {r.media.length > 0 && <div className="flex gap-2">{r.media.map((m) => <a key={m} href={m} target="_blank" rel="noreferrer"><Img src={m} alt="Review photo" className="size-16 rounded-lg" /></a>)}</div>}
              <ReplyForm kind="review" id={r.id} initial={r.sellerReply} placeholder="Reply to this review…" />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4"><PaginationLinks page={page} pages={Math.max(1, Math.ceil(total / 15))} buildHref={(n) => `/seller/reviews?${new URLSearchParams({ ...(filter !== "all" ? { filter } : {}), page: String(n) })}`} /></div>
    </div>
  );
}
