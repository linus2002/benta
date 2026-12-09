import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Newspaper } from "lucide-react";
import { getFeed } from "@/server/social/service";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { EmptyState, PageHeader } from "@/components/common/primitives";
import { PostCard } from "@/components/feed/post-card";
import { PostComposer } from "@/components/feed/composer";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toPostView } from "./serialize";

export const metadata: Metadata = { title: "Feed" };

export default async function FeedPage({ searchParams }: { searchParams: Promise<{ tab?: string; cursor?: string }> }) {
  await io();
  const sp = await searchParams;
  const user = await getCurrentUser();
  const tab = sp.tab === "following" && user ? "following" : "foryou";
  const [{ posts, next }, stores] = await Promise.all([
    getFeed(user?.id ?? null, { tab, cursor: sp.cursor }),
    user ? db.store.findMany({ where: { ownerId: user.id, status: "ACTIVE" }, select: { id: true, name: true } }) : [],
  ]);
  const href = (extra: Record<string, string>) => `/feed?${new URLSearchParams({ ...(tab === "following" ? { tab } : {}), ...extra })}`;
  return (
    <div className="container-page max-w-2xl space-y-4 py-6">
      <PageHeader title="Feed" description="Hauls, reviews and drops from shoppers and stores." />
      <div className="flex gap-2 text-sm">
        <Link href="/feed" className={cn("rounded-full border px-3 py-1", tab === "foryou" ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>For you</Link>
        <Link href={user ? "/feed?tab=following" : "/login?next=/feed?tab=following"} className={cn("rounded-full border px-3 py-1", tab === "following" ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>Following</Link>
      </div>
      {user ? <PostComposer stores={stores} /> : (
        <p className="rounded-xl border bg-card p-4 text-sm"><Link href="/login?next=/feed" className="text-primary underline">Log in</Link> to share your finds.</p>
      )}
      {posts.length === 0 ? (
        <EmptyState icon={Newspaper} title={tab === "following" ? "Nothing from people you follow yet" : "No posts yet"} description={tab === "following" ? "Follow stores to see their posts here." : "Be the first to post!"} />
      ) : (
        posts.map((p) => <PostCard key={p.id} post={toPostView(p)} meId={user?.id ?? null} isAdmin={user?.roles.includes("ADMIN")} />)
      )}
      <div className="flex justify-center gap-2">
        {sp.cursor && <Button variant="outline" render={<Link href={href({})} />}>Back to latest</Button>}
        {next && <Button variant="outline" render={<Link href={href({ cursor: next })} />}>Older posts</Button>}
      </div>
    </div>
  );
}
