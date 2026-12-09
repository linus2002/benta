import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { CircleHelp } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { db } from "@/server/db";
import { EmptyState, Img, PageHeader, PaginationLinks } from "@/components/common/primitives";
import { ReplyForm } from "@/components/seller/reply-form";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";

export const metadata: Metadata = { title: "Questions" };

export default async function QuestionsPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  await io();
  const ctx = await sellerPage("chat", "/seller/questions");
  const sp = await searchParams;
  const tab = sp.tab === "answered" ? "answered" : "open";
  const page = Math.max(1, Number(sp.page) || 1);
  const where = { product: { storeId: ctx.store.id }, answer: tab === "open" ? null : { not: null } };
  const [items, total, open] = await Promise.all([
    db.productQuestion.findMany({ where, orderBy: { createdAt: tab === "open" ? "asc" : "desc" }, take: 20, skip: (page - 1) * 20, include: { asker: { select: { name: true } }, product: { select: { name: true, slug: true, images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } } } } }),
    db.productQuestion.count({ where }),
    db.productQuestion.count({ where: { product: { storeId: ctx.store.id }, answer: null } }),
  ]);
  return (
    <div>
      <PageHeader title="Product questions" description="Answers are public on the product page." />
      <div className="mb-3 flex gap-1">
        {(["open", "answered"] as const).map((t) => (
          <Link key={t} href={t === "open" ? "/seller/questions" : "/seller/questions?tab=answered"} className={cn("rounded-full border px-3 py-1 text-sm", tab === t ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>
            {t === "open" ? `Unanswered ${open}` : "Answered"}
          </Link>
        ))}
      </div>
      {items.length === 0 ? <EmptyState icon={CircleHelp} title={tab === "open" ? "No unanswered questions" : "No answered questions yet"} /> : (
        <ul className="space-y-3">
          {items.map((q) => (
            <li key={q.id} className="space-y-3 rounded-xl border bg-card p-4">
              <Link href={`/product/${q.product.slug}`} target="_blank" className="flex items-center gap-2 text-xs text-muted-foreground hover:text-primary">
                <Img src={q.product.images[0]?.url} alt="" className="size-8 rounded" /> {q.product.name}
              </Link>
              <p className="text-sm"><span className="font-medium">{q.asker.name}</span> <span className="text-xs text-muted-foreground">· {formatDistanceToNow(q.createdAt, { addSuffix: true })}</span></p>
              <p>{q.question}</p>
              <ReplyForm kind="question" id={q.id} initial={q.answer} placeholder="Write an answer…" />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4"><PaginationLinks page={page} pages={Math.max(1, Math.ceil(total / 20))} buildHref={(n) => `/seller/questions?${new URLSearchParams({ ...(tab === "answered" ? { tab } : {}), page: String(n) })}`} /></div>
    </div>
  );
}
