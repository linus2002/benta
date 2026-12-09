import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { ShieldCheck } from "lucide-react";
import { requireAdminPage } from "@/server/auth/guards";
import { listFlaggedContent } from "@/server/admin/platform";
import { EmptyState, PageHeader, PaginationLinks, Stars, StatusPill } from "@/components/common/primitives";
import { FilterBar } from "@/components/admin/filters";
import { ContentToggle } from "@/components/admin/toggles";
import { formatDistanceToNow } from "date-fns";

export const metadata: Metadata = { title: "Moderation" };

export default async function ModerationPage({ searchParams }: { searchParams: Promise<{ kind?: string; page?: string }> }) {
  await io();
  await requireAdminPage("content.moderate");
  const sp = await searchParams;
  const kind = sp.kind === "posts" ? "posts" : "reviews";
  const r = await listFlaggedContent(kind, Number(sp.page) || 1);
  return (
    <div>
      <PageHeader title="Moderation" description="Reviews flagged by the fake-review score (new accounts, bursts, copy-pasted text) and hidden content you can restore." />
      <FilterBar base="/admin/moderation" param="kind" current={kind} q={false} tabs={[["reviews", "Reviews"], ["posts", "Hidden posts"]]} />
      {r.total === 0 ? <EmptyState icon={ShieldCheck} title="All clear" /> : (
        <ul className="space-y-2">
          {r.reviews.map((v) => (
            <li key={v.id} className="flex flex-wrap items-start gap-3 rounded-xl border bg-card p-4 text-sm">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2"><Stars value={v.rating} /> <Link href={`/product/${v.product.slug}`} className="text-xs hover:underline">{v.product.name}</Link></p>
                <p className="mt-1">{v.body ?? <span className="text-muted-foreground">(no text)</span>}</p>
                <p className="mt-1 text-xs text-muted-foreground">by <Link href={`/admin/users/${v.user.id}`} className="hover:underline">{v.user.name}</Link> · {formatDistanceToNow(v.createdAt, { addSuffix: true })} · suspicion {(v.suspicionScore * 100).toFixed(0)}%</p>
              </div>
              <StatusPill tone={v.status === "PUBLISHED" ? "green" : v.status === "FLAGGED" ? "amber" : "gray"}>{v.status.toLowerCase()}</StatusPill>
              <ContentToggle kind="review" id={v.id} visible={v.status !== "HIDDEN"} />
            </li>
          ))}
          {r.posts.map((p) => (
            <li key={p.id} className="flex flex-wrap items-start gap-3 rounded-xl border bg-card p-4 text-sm">
              <div className="min-w-0 flex-1"><p className="line-clamp-3">{p.body}</p><p className="mt-1 text-xs text-muted-foreground">by <Link href={`/admin/users/${p.author.id}`} className="hover:underline">{p.author.name}</Link> · {formatDistanceToNow(p.createdAt, { addSuffix: true })}</p></div>
              <ContentToggle kind="post" id={p.id} visible={false} />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={(n) => `/admin/moderation?kind=${kind}&page=${n}`} /></div>
    </div>
  );
}
