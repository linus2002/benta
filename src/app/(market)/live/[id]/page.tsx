import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { getLivestream } from "@/server/live/service";
import { getCurrentUser } from "@/server/auth/session";
import { isFollowing } from "@/server/engagement/service";
import { LiveRoom } from "@/components/live/live-room";
import { FollowStoreButton } from "@/components/product/product-interactions";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Live" };

export default async function LiveRoomPage({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const { id } = await params;
  const l = await getLivestream(id);
  if (!l || l.status === "CANCELLED") notFound();
  const user = await getCurrentUser();
  const following = user ? await isFollowing(user.id, l.store.id) : false;
  return (
    <div className="container-page space-y-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href={`/store/${l.store.slug}`}><Avatar className="size-11"><AvatarImage src={l.store.logoUrl ?? undefined} alt="" /><AvatarFallback>{l.store.name[0]}</AvatarFallback></Avatar></Link>
          <div>
            <h1 className="font-semibold">{l.title}</h1>
            <p className="text-sm text-muted-foreground">
              <Link href={`/store/${l.store.slug}`} className="hover:text-foreground">{l.store.name}</Link>
              {l.status === "SCHEDULED" && ` · starts ${format(l.scheduledAt, "EEE, MMM d · h:mm a")}`}
              {l.status === "ENDED" && " · this stream has ended"}
            </p>
          </div>
        </div>
        <FollowStoreButton storeId={l.store.id} following={following} loggedIn={!!user} next={`/live/${id}`} />
      </div>
      {l.description && <p className="text-sm text-muted-foreground">{l.description}</p>}
      <LiveRoom
        id={l.id}
        status={l.status}
        streamUrl={l.streamUrl}
        coverUrl={l.coverUrl}
        loggedIn={!!user}
        initialPinned={l.pinnedProductId}
        initialViewers={l.viewerCount}
        initialComments={[...l.comments].reverse().map((c) => ({ id: c.id, body: c.body, user: c.user.name, createdAt: c.createdAt }))}
        products={l.products.filter((p) => p.product.status === "ACTIVE").map((p) => ({ id: p.product.id, slug: p.product.slug, name: p.product.name, basePrice: p.product.basePrice, image: p.product.images[0]?.url ?? null, variants: p.product.variants }))}
        vouchers={l.vouchers.map((v) => ({ id: v.id, code: v.code, title: v.title, minSpend: v.minSpend, left: v.usageLimit != null ? Math.max(0, v.usageLimit - v.usedCount) : null }))}
      />
    </div>
  );
}
