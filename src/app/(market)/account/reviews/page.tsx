import type { Metadata } from "next";
import Link from "next/link";
import { Star } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { pendingReviewItems } from "@/server/reviews/service";
import { db } from "@/server/db";
import { EmptyState, Img, PageHeader, Stars } from "@/components/common/primitives";
import { ReviewDialog } from "@/components/account/review-form";
import { format } from "date-fns";

export const metadata: Metadata = { title: "My reviews" };

export default async function ReviewsPage() {
  const user = await requireUserPage("/account/reviews");
  const [pending, mine] = await Promise.all([
    pendingReviewItems(user.id),
    db.review.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 30, include: { product: { select: { name: true, slug: true } } } }),
  ]);
  return (
    <div className="space-y-8">
      <PageHeader title="Reviews" description="Only verified purchases can be reviewed. Honest reviews help other buyers." />
      <section>
        <h2 className="mb-3 font-semibold">To review ({pending.length})</h2>
        {pending.length === 0 ? (
          <EmptyState icon={Star} title="Nothing to review" description="Completed orders will appear here." />
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {pending.map((i) => (
              <li key={i.id} className="flex items-center gap-3 p-4 text-sm">
                <Img src={i.imageUrl} alt="" className="size-14 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-1">{i.productName}</p>
                  <p className="text-xs text-muted-foreground">{i.order.store.name} · {i.order.number}{i.order.completedAt ? ` · completed ${format(i.order.completedAt, "MMM d")}` : ""}</p>
                </div>
                <ReviewDialog orderItemId={i.id} productName={i.productName} />
              </li>
            ))}
          </ul>
        )}
      </section>
      {mine.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">My reviews</h2>
          <ul className="divide-y rounded-xl border bg-card">
            {mine.map((r) => (
              <li key={r.id} className="space-y-1 p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <Link href={`/product/${r.product.slug}`} className="line-clamp-1 font-medium hover:text-primary">{r.product.name}</Link>
                  <span className="text-xs text-muted-foreground">{format(r.createdAt, "MMM d, yyyy")}</span>
                </div>
                <Stars value={r.rating} size={12} />
                {r.status !== "PUBLISHED" && <p className="text-xs text-amber-700">Under moderation review</p>}
                {r.body && <p className="text-muted-foreground">{r.body}</p>}
                {r.sellerReply && <p className="rounded-lg bg-muted p-2 text-xs">Seller: {r.sellerReply}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
