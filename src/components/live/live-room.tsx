"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, Pin, Send, ShoppingCart, Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Img } from "@/components/common/primitives";
import { useRealtime, useRun } from "@/components/common/client";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";
import { addToCartAction } from "@/server/cart/actions";
import { claimLiveVoucherAction, liveCommentAction } from "@/server/actions/buyer";
import { LivePlayer } from "./live-player";

type LiveProduct = { id: string; slug: string; name: string; basePrice: number; image: string | null; variants: { id: string; name: string; price: number; stock: number }[] };
type Comment = { id: string; body: string; user: string; createdAt: string | Date };
type Voucher = { id: string; code: string; title: string; minSpend: number; left: number | null };

export function LiveRoom({
  id, status: initialStatus, streamUrl, coverUrl, products, initialComments, initialPinned, initialViewers, vouchers: initialVouchers, loggedIn,
}: {
  id: string; status: string; streamUrl: string | null; coverUrl: string | null; products: LiveProduct[]; initialComments: Comment[];
  initialPinned: string | null; initialViewers: number; vouchers: Voucher[]; loggedIn: boolean;
}) {
  const router = useRouter();
  const { run } = useRun();
  const [status, setStatus] = useState(initialStatus);
  const [comments, setComments] = useState(initialComments);
  const [pinned, setPinned] = useState(initialPinned);
  const [viewers, setViewers] = useState(initialViewers);
  const [vouchers, setVouchers] = useState(initialVouchers);
  const [text, setText] = useState("");
  const [posting, startPost] = useTransition();
  const listRef = useRef<HTMLDivElement>(null);
  const live = status === "LIVE";

  useRealtime(`live=${id}`, (e) => {
    if (e.channel !== `live:${id}`) return;
    if (e.type === "comment") setComments((c) => [...c.slice(-199), e.comment as Comment]);
    if (e.type === "viewers") setViewers(Number(e.count) || 0);
    if (e.type === "pin") setPinned((e.productId as string | null) ?? null);
    if (e.type === "status") { setStatus(e.status as string); router.refresh(); }
    if (e.type === "voucher") {
      const v = e.voucher as { id: string; title: string; code: string };
      setVouchers((list) => (list.some((x) => x.id === v.id) ? list : [...list, { ...v, minSpend: 0, left: null }]));
      toast(`🎁 New live voucher: ${v.title}`);
    }
  });

  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [comments.length]);

  const needLogin = () => {
    if (loggedIn) return false;
    router.push(`/login?next=/live/${id}`);
    return true;
  };

  const post = () => {
    if (needLogin() || !text.trim()) return;
    startPost(async () => {
      const r = await liveCommentAction(id, text);
      if (r.ok) setText("");
      else toast.error(r.error);
    });
  };

  const addToCart = (p: LiveProduct) => {
    if (needLogin()) return;
    const v = p.variants.find((x) => x.stock > 0);
    if (!v) return toast.error("Out of stock");
    if (p.variants.length > 1) return router.push(`/product/${p.slug}`);
    run(() => addToCartAction({ variantId: v.id, quantity: 1 }), { refresh: false });
  };

  const pinnedProduct = products.find((p) => p.id === pinned);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="space-y-3">
        <div className="relative">
          <LivePlayer src={streamUrl} poster={coverUrl} live={live} />
          <div className="absolute top-3 left-3 flex gap-2">
            {live && <span className="rounded bg-sale px-2 py-0.5 text-xs font-bold text-white">LIVE</span>}
            <span className="flex items-center gap-1 rounded bg-black/60 px-2 py-0.5 text-xs text-white"><Eye className="size-3" /> {viewers}</span>
          </div>
          {pinnedProduct && (
            <div className="absolute right-3 bottom-3 left-3 flex items-center gap-3 rounded-xl bg-background/95 p-2 shadow-lg sm:left-auto sm:w-80">
              <Img src={pinnedProduct.image} alt="" className="size-12 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 text-[11px] text-primary"><Pin className="size-3" /> Pinned</p>
                <p className="truncate text-sm">{pinnedProduct.name}</p>
                <p className="text-sm font-semibold">{peso(pinnedProduct.basePrice)}</p>
              </div>
              <Button size="sm" onClick={() => addToCart(pinnedProduct)}><ShoppingCart /> Buy</Button>
            </div>
          )}
        </div>

        {vouchers.length > 0 && (
          <div className="scrollbar-none flex gap-2 overflow-x-auto">
            {vouchers.map((v) => (
              <div key={v.id} className="flex shrink-0 items-center gap-3 rounded-lg border border-dashed border-sale/50 bg-sale/5 px-3 py-2 text-sm">
                <Tag className="size-4 text-sale" />
                <span><b>{v.title}</b>{v.minSpend ? <span className="text-xs text-muted-foreground"> · min {peso(v.minSpend, { short: true })}</span> : null}{v.left != null && <span className="text-xs text-muted-foreground"> · {v.left} left</span>}</span>
                <Button size="xs" disabled={!live} onClick={() => !needLogin() && run(() => claimLiveVoucherAction(v.id), { refresh: false, success: `Claimed! Use code ${v.code} at checkout.` })}>Claim</Button>
              </div>
            ))}
          </div>
        )}

        <section className="rounded-xl border bg-card">
          <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Products in this live ({products.length})</h2>
          <ul className="divide-y">
            {products.map((p) => (
              <li key={p.id} className={cn("flex items-center gap-3 p-3", p.id === pinned && "bg-primary/5")}>
                <Link href={`/product/${p.slug}`}><Img src={p.image} alt="" className="size-14 rounded-lg" /></Link>
                <div className="min-w-0 flex-1">
                  <Link href={`/product/${p.slug}`} className="line-clamp-1 text-sm hover:text-primary">{p.name}</Link>
                  <p className="text-sm font-semibold">{peso(p.basePrice)}</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => addToCart(p)} disabled={!p.variants.some((v) => v.stock > 0)}>
                  {p.variants.some((v) => v.stock > 0) ? (p.variants.length > 1 ? "Options" : "Add") : "Sold out"}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <aside className="flex h-[70dvh] flex-col rounded-xl border bg-card lg:sticky lg:top-24">
        <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Live chat</h2>
        <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-3 text-sm">
          {comments.length === 0 && <p className="text-center text-xs text-muted-foreground">No comments yet. Say hi!</p>}
          {comments.map((c) => <p key={c.id}><span className="font-medium text-primary">{c.user}</span> {c.body}</p>)}
        </div>
        <form className="flex gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); post(); }}>
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder={live ? (loggedIn ? "Say something…" : "Log in to chat") : "Chat is closed"} disabled={!live} aria-label="Comment" />
          <Button type="submit" size="icon" disabled={!live || posting || !text.trim()} aria-label="Send"><Send /></Button>
        </form>
      </aside>
    </div>
  );
}
