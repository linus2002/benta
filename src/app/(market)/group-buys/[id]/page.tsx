import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { CheckCircle2, Clock, Store, Users, XCircle } from "lucide-react";
import { getGroupBuy } from "@/server/groupbuy/service";
import { groupVariantPrice } from "@/server/promotions/pricing";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { Img, StatusPill } from "@/components/common/primitives";
import { Countdown } from "@/components/common/client";
import { InviteLink, JoinGroupBuyForm, LeaveGroupBuyButton } from "@/components/groupbuy/group-buy-forms";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { peso } from "@/lib/money";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Group buy" };

const shortName = (n: string) => {
  const [first, last] = n.trim().split(/\s+/);
  return last ? `${first} ${last[0]}.` : first;
};

export default async function GroupBuyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ref?: string }> }) {
  await io();
  const [{ id }, { ref }] = await Promise.all([params, searchParams]);
  const g = await getGroupBuy(id);
  if (!g) notFound();
  const user = await getCurrentUser();
  const mine = user ? g.participants.find((p) => p.userId === user.id) : undefined;
  const open = g.status === "OPEN" && g.deadline > new Date();
  const count = g.participants.length;
  const pct = Math.min(100, Math.round((count / g.minParticipants) * 100));
  const full = g.maxParticipants != null && count >= g.maxParticipants;
  const isOwner = user && (await db.store.count({ where: { id: g.store.id, ownerId: user.id } })) > 0;
  const addresses = user && !mine && open
    ? await db.address.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] })
    : [];
  const variants = g.product.variants.map((v) => ({ id: v.id, name: v.name, stock: v.stock, groupPrice: groupVariantPrice(v.price, g.product.basePrice, g.groupPrice) }));
  const inviteUrl = user ? `${process.env.APP_URL ?? ""}/group-buys/${g.id}?ref=${user.id}` : null;

  return (
    <div className="container-page grid gap-6 py-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-5">
        <div className="flex gap-4">
          <Link href={`/product/${g.product.slug}`} className="shrink-0"><Img src={g.product.images[0]?.url} alt="" className="size-28 rounded-xl sm:size-40" /></Link>
          <div className="space-y-2">
            <h1 className="text-xl font-semibold">{g.title}</h1>
            <Link href={`/product/${g.product.slug}`} className="text-sm text-muted-foreground hover:text-primary">{g.product.name}</Link>
            <p className="text-2xl font-bold text-sale">{peso(g.groupPrice)} <span className="text-sm font-normal text-muted-foreground line-through">{peso(g.product.basePrice)}</span></p>
            <Link href={`/store/${g.store.slug}`} className="flex items-center gap-1 text-sm hover:text-primary"><Store className="size-4" /> {g.store.name}</Link>
          </div>
        </div>

        <section className="space-y-3 rounded-xl border bg-card p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-1.5 font-medium"><Users className="size-4" /> {count} of {g.minParticipants} needed{g.maxParticipants ? ` · max ${g.maxParticipants}` : ""}</span>
            {open ? (
              <span className="flex items-center gap-1 text-muted-foreground"><Clock className="size-4" /> <Countdown to={g.deadline} /></span>
            ) : g.status === "SUCCEEDED" ? (
              <StatusPill tone="green">Succeeded</StatusPill>
            ) : g.status === "FAILED" ? (
              <StatusPill tone="gray">Didn&apos;t reach goal</StatusPill>
            ) : (
              <StatusPill tone="amber">Closing…</StatusPill>
            )}
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
          <p className="text-xs text-muted-foreground">
            {count >= g.minParticipants ? "Goal reached! Orders will be created when the group closes." : `${g.minParticipants - count} more needed`} · Closes {format(g.deadline, "MMM d, h:mm a")}
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold">Participants</h2>
          {count === 0 ? (
            <p className="text-sm text-muted-foreground">Be the first to join.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {g.participants.map((p) => (
                <li key={p.userId} className="flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-xs">
                  <Avatar className="size-6"><AvatarImage src={p.user.avatarUrl ?? undefined} alt="" /><AvatarFallback>{p.user.name[0]}</AvatarFallback></Avatar>
                  {shortName(p.user.name)}{p.userId === g.hostId && " (host)"}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border bg-muted/30 p-4 text-sm">
          <h2 className="mb-2 font-semibold">How it works</h2>
          <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
            <li>Join with your variant, quantity and delivery address. You&apos;re not charged.</li>
            <li>Invite friends with your link to help reach the goal.</li>
            <li>If {g.minParticipants} buyers join by the deadline, everyone gets a cash-on-delivery order at the group price.</li>
            <li>If the goal isn&apos;t met, the group closes and nothing is ordered.</li>
          </ol>
        </section>
      </div>

      <aside className="h-fit space-y-4 rounded-xl border bg-card p-4 lg:sticky lg:top-24">
        {mine ? (
          <div className="space-y-3">
            <p className="flex items-center gap-2 font-medium text-primary"><CheckCircle2 className="size-5" /> You&apos;re in this group ({mine.quantity} pc{mine.quantity > 1 ? "s" : ""})</p>
            {mine.orderId && <Button render={<Link href={`/account/orders/${mine.orderId}`} />} className="w-full">View your order</Button>}
            {open && inviteUrl && (
              <>
                <p className="text-sm text-muted-foreground">Share your link to fill the group faster:</p>
                <InviteLink url={inviteUrl} />
                <LeaveGroupBuyButton groupBuyId={g.id} />
              </>
            )}
          </div>
        ) : !open ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><XCircle className="size-5" /> This group buy has closed.</p>
        ) : full ? (
          <p className="text-sm text-muted-foreground">This group is full.</p>
        ) : !user ? (
          <div className="space-y-2 text-sm">
            <p>Log in to join this group buy.</p>
            <Button render={<Link href={`/login?next=${encodeURIComponent(`/group-buys/${g.id}${ref ? `?ref=${ref}` : ""}`)}`} />} className="w-full">Log in to join</Button>
          </div>
        ) : isOwner ? (
          <p className="text-sm text-muted-foreground">This is your store&apos;s group buy. Manage it in the <Link href="/seller/group-buys" className="text-primary underline">Seller Center</Link>.</p>
        ) : (
          <>
            <h2 className="font-semibold">Join this group buy</h2>
            <JoinGroupBuyForm
              groupBuyId={g.id}
              refId={ref}
              variants={variants}
              addresses={addresses.map((a) => ({ id: a.id, label: a.label, isDefault: a.isDefault, summary: `${a.line1}, ${a.city}` }))}
            />
          </>
        )}
      </aside>
    </div>
  );
}
