"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BadgeCheck, Heart, MessageCircle, Send, Share2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Img } from "@/components/common/primitives";
import { ActionButton } from "@/components/common/client";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";
import { addCommentAction, deletePostAction, toggleLikeAction } from "@/server/actions/buyer";

export type PostView = {
  id: string;
  body: string;
  media: string[];
  createdAt: string;
  likeCount: number;
  commentCount: number;
  liked: boolean;
  author: { id: string; name: string; avatarUrl: string | null };
  store: { name: string; slug: string; logoUrl: string | null; isOfficial: boolean } | null;
  products: { id: string; slug: string; name: string; basePrice: number; image: string | null }[];
  comments: { id: string; body: string; user: string }[];
};

export function PostCard({ post, meId, isAdmin, full }: { post: PostView; meId: string | null; isAdmin?: boolean; full?: boolean }) {
  const router = useRouter();
  const [liked, setLiked] = useState(post.liked);
  const [likes, setLikes] = useState(post.likeCount);
  const [comments, setComments] = useState(post.comments);
  const [count, setCount] = useState(post.commentCount);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const who = post.store ? { name: post.store.name, avatar: post.store.logoUrl, href: `/store/${post.store.slug}` } : { name: post.author.name, avatar: post.author.avatarUrl, href: null };

  const login = () => router.push(`/login?next=${encodeURIComponent(full ? `/feed/${post.id}` : "/feed")}`);

  const like = () => {
    if (!meId) return login();
    const next = !liked;
    setLiked(next);
    setLikes((n) => n + (next ? 1 : -1));
    start(async () => {
      const r = await toggleLikeAction(post.id);
      if (!r.ok) {
        setLiked(!next);
        setLikes((n) => n + (next ? -1 : 1));
        toast.error(r.error);
      }
    });
  };

  const comment = () => {
    if (!meId) return login();
    const body = text.trim();
    if (!body) return;
    start(async () => {
      const r = await addCommentAction(post.id, body);
      if (r.ok) {
        setComments((c) => [...c, { id: `tmp-${Date.now()}`, body, user: "You" }]);
        setCount((n) => n + 1);
        setText("");
      } else toast.error(r.error);
    });
  };

  const share = async () => {
    const url = `${location.origin}/feed/${post.id}`;
    if (navigator.share) await navigator.share({ url }).catch(() => {});
    else await navigator.clipboard.writeText(url).then(() => toast.success("Link copied"));
  };

  return (
    <article className="space-y-3 rounded-xl border bg-card p-4">
      <header className="flex items-center gap-3">
        <Avatar className="size-10"><AvatarImage src={who.avatar ?? undefined} alt="" /><AvatarFallback>{who.name[0]}</AvatarFallback></Avatar>
        <div className="min-w-0 flex-1 text-sm">
          <p className="flex items-center gap-1 font-medium">
            {who.href ? <Link href={who.href} className="hover:text-primary">{who.name}</Link> : who.name}
            {post.store?.isOfficial && <BadgeCheck className="size-4 text-primary" aria-label="Official store" />}
          </p>
          <Link href={`/feed/${post.id}`} className="text-xs text-muted-foreground hover:underline">{formatDistanceToNow(new Date(post.createdAt), { addSuffix: true })}</Link>
        </div>
        {meId && (meId === post.author.id || isAdmin) && (
          <ActionButton variant="ghost" size="sm" action={() => deletePostAction(post.id)} onSuccess={() => full && router.push("/feed")} confirm={{ title: "Delete this post?", confirmLabel: "Delete", destructive: true }}>
            Delete
          </ActionButton>
        )}
      </header>

      <p className={cn("text-sm whitespace-pre-line", !full && "line-clamp-6")}>{post.body}</p>

      {post.media.length > 0 && (
        <div className={cn("grid gap-1.5 overflow-hidden rounded-lg", post.media.length > 1 && "grid-cols-2")}>
          {post.media.slice(0, full ? 6 : 4).map((m) => <Img key={m} src={m} alt="" className={cn("w-full", post.media.length > 1 ? "aspect-square" : "max-h-[480px]")} />)}
        </div>
      )}

      {post.products.length > 0 && (
        <div className="scrollbar-none flex gap-2 overflow-x-auto">
          {post.products.map((p) => (
            <Link key={p.id} href={`/product/${p.slug}`} className="flex w-56 shrink-0 items-center gap-2 rounded-lg border p-2 hover:border-primary">
              <Img src={p.image} alt="" className="size-12 rounded" />
              <div className="min-w-0 text-xs">
                <p className="line-clamp-2">{p.name}</p>
                <p className="font-semibold">{peso(p.basePrice)}</p>
              </div>
            </Link>
          ))}
        </div>
      )}

      <div className="flex items-center gap-1 border-t pt-2 text-sm">
        <Button variant="ghost" size="sm" onClick={like} aria-pressed={liked}>
          <Heart className={cn(liked && "fill-sale text-sale")} /> {likes}
        </Button>
        <Button variant="ghost" size="sm" render={<Link href={`/feed/${post.id}`} />}><MessageCircle /> {count}</Button>
        <Button variant="ghost" size="sm" onClick={share} className="ml-auto"><Share2 /> Share</Button>
      </div>

      {comments.length > 0 && (
        <ul className="space-y-1 text-sm">
          {comments.map((c) => <li key={c.id}><span className="font-medium">{c.user}</span> {c.body}</li>)}
          {!full && count > comments.length && <li><Link href={`/feed/${post.id}`} className="text-xs text-muted-foreground hover:underline">View all {count} comments</Link></li>}
        </ul>
      )}

      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); comment(); }}>
        <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={meId ? "Add a comment…" : "Log in to comment"} aria-label="Comment" onFocus={() => !meId && login()} />
        <Button type="submit" size="icon" variant="outline" disabled={pending || !text.trim()} aria-label="Post comment"><Send /></Button>
      </form>
    </article>
  );
}
