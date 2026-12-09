import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BadgeCheck, CalendarDays, Megaphone, MapPin, Radio, Star, Users } from "lucide-react";
import { db } from "@/server/db";
import { getCurrentUser } from "@/server/auth/session";
import { isFollowing } from "@/server/engagement/service";
import { Listing, type RawSearch } from "@/components/market/listing";
import { ProductGridSkeleton } from "@/components/product/product-card";
import { ChatSellerButton, ClaimVoucherButton, FollowStoreButton, ReportButton } from "@/components/product/product-interactions";
import { Img } from "@/components/common/primitives";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { compactNumber, peso } from "@/lib/money";
import { format } from "date-fns";
import { io } from "next/cache";
import { JsonLd } from "@/components/seo/json-ld";
import { absUrl, metaDescription } from "@/lib/seo";
import { site } from "@/config/site";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<RawSearch> };

const load = (slug: string) =>
  db.store.findFirst({
    where: { slug, status: "ACTIVE" },
    include: { _count: { select: { products: { where: { status: "ACTIVE" } } } } },
  });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = await load((await params).slug);
  if (!s) return { title: "Store not found", robots: { index: false } };
  const description = metaDescription(s.description, `Shop ${s.name} on ${site.name}${s.city ? `, ships from ${s.city}` : ""}.`);
  const image = s.coverUrl ?? s.logoUrl;
  return {
    title: s.name,
    description,
    alternates: { canonical: `/store/${s.slug}` },
    openGraph: { title: s.name, description, url: `/store/${s.slug}`, ...(image ? { images: [{ url: absUrl(image), alt: s.name }] } : {}) },
  };
}

export default async function StorePage({ params, searchParams }: Props) {
  await io(); // request-time render (prices, flash sales, stock change constantly)
  const { slug } = await params;
  const raw = await searchParams;
  const store = await load(slug);
  if (!store) notFound();
  const user = await getCurrentUser();
  const here = `/store/${slug}`;
  const now = new Date();

  const [following, vouchers, live] = await Promise.all([
    user ? isFollowing(user.id, store.id) : false,
    db.voucher.findMany({
      where: { storeId: store.id, scope: "STORE", isActive: true, isPublic: true, startsAt: { lte: now }, endsAt: { gt: now } },
      orderBy: { endsAt: "asc" },
      take: 6,
      include: user ? { claims: { where: { userId: user.id }, select: { userId: true } } } : undefined,
    }),
    db.livestream.findFirst({ where: { storeId: store.id, status: "LIVE" }, select: { id: true, title: true } }),
  ]);

  return (
    <div className="pb-8">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Store",
          name: store.name,
          url: absUrl(here),
          ...(store.logoUrl ? { logo: absUrl(store.logoUrl), image: absUrl(store.logoUrl) } : {}),
          ...(store.description ? { description: metaDescription(store.description) } : {}),
          ...(store.city ? { address: { "@type": "PostalAddress", addressLocality: store.city, addressRegion: store.province ?? undefined, addressCountry: "PH" } } : {}),
          ...(store.ratingCount > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: store.rating.toFixed(1), reviewCount: store.ratingCount, bestRating: 5 } } : {}),
        }}
      />
      <div className="relative h-40 bg-gradient-to-r from-primary/80 to-primary sm:h-52">
        {store.coverUrl && <Img src={store.coverUrl} alt="" className="size-full" />}
      </div>
      <div className="container-page">
        <div className="-mt-12 flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-sm sm:flex-row sm:items-center">
          <Avatar className="size-20 border-4 border-card"><AvatarImage src={store.logoUrl ?? undefined} alt="" /><AvatarFallback className="text-2xl">{store.name[0]}</AvatarFallback></Avatar>
          <div className="flex-1 space-y-1">
            <h1 className="flex items-center gap-1.5 text-xl font-semibold">{store.name}{store.isOfficial && <BadgeCheck className="size-5 text-primary" aria-label="Official store" />}</h1>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="flex items-center gap-1"><Star className="size-3.5 fill-rating text-rating" />{store.rating.toFixed(1)} ({compactNumber(store.ratingCount)})</span>
              <span className="flex items-center gap-1"><Users className="size-3.5" />{compactNumber(store.followerCount)} followers</span>
              <span>{store._count.products} products</span>
              {store.city && <span className="flex items-center gap-1"><MapPin className="size-3.5" />{[store.city, store.province].filter(Boolean).join(", ")}</span>}
              <span className="flex items-center gap-1"><CalendarDays className="size-3.5" />Joined {format(store.createdAt, "MMM yyyy")}</span>
            </div>
            {!store.isOpen && <p className="text-sm font-medium text-sale">This store is on vacation — orders are paused.</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <FollowStoreButton storeId={store.id} following={following} loggedIn={!!user} next={here} size="default" />
            <ChatSellerButton storeId={store.id} loggedIn={!!user} next={here} isOwner={user?.id === store.ownerId} variant="default" size="default" />
            <ReportButton targetType="STORE" targetId={store.id} loggedIn={!!user} />
          </div>
        </div>

        {live && (
          <Link href={`/live/${live.id}`} className="mt-4 flex items-center gap-3 rounded-xl border border-sale/40 bg-sale/5 p-3 text-sm hover:bg-sale/10">
            <Radio className="size-4 animate-pulse text-sale" /> <span className="font-medium text-sale">LIVE now:</span> {live.title}
          </Link>
        )}

        {store.announcement && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-surface p-3 text-sm"><Megaphone className="mt-0.5 size-4 shrink-0 text-primary" />{store.announcement}</p>
        )}

        {vouchers.length > 0 && (
          <div className="scrollbar-none mt-4 flex gap-3 overflow-x-auto">
            {vouchers.map((v) => (
              <div key={v.id} className="flex w-60 shrink-0 items-center justify-between gap-2 rounded-xl border border-dashed border-sale/50 bg-sale/5 p-3">
                <div>
                  <p className="font-semibold text-sale">{v.discountType === "PERCENT" ? `${v.value / 100}% off` : `${peso(v.value, { short: true })} off`}</p>
                  <p className="text-xs text-muted-foreground">Min. spend {peso(v.minSpend, { short: true })}{v.maxDiscount ? ` · cap ${peso(v.maxDiscount, { short: true })}` : ""}</p>
                  <p className="text-[11px] text-muted-foreground">Until {format(v.endsAt, "MMM d")}</p>
                </div>
                <ClaimVoucherButton voucherId={v.id} claimed={"claims" in v && Array.isArray(v.claims) && v.claims.length > 0} loggedIn={!!user} next={here} />
              </div>
            ))}
          </div>
        )}

        {store.description && <p className="mt-6 max-w-3xl text-sm text-muted-foreground">{store.description}</p>}

        <div className="mt-6">
          <Suspense key={JSON.stringify(raw)} fallback={<ProductGridSkeleton />}>
            <Listing basePath={here} raw={raw} fixed={{ store: slug }} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
