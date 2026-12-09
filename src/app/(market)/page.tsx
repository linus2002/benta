import Link from "next/link";
import { BadgeCheck, Radio, Users, Zap } from "lucide-react";
import { getCurrentUser } from "@/server/auth/session";
import {
  getBanners, getCategoriesTree, getFeaturedStores, getFlashDeals, getProductSection, getRecentlyViewed, getRecommendations,
} from "@/server/catalog/service";
import { listLivestreams } from "@/server/live/service";
import { listGroupBuys } from "@/server/groupbuy/service";
import { CategoryIcon } from "@/components/market/category-icon";
import { HeroCarousel } from "@/components/market/hero-carousel";
import { ProductGrid, ProductRail } from "@/components/product/product-card";
import { Img, SectionHeader, Stars } from "@/components/common/primitives";
import { Countdown } from "@/components/common/client";
import { peso, compactNumber } from "@/lib/money";
import { io } from "next/cache";
import { site } from "@/config/site";
import { JsonLd } from "@/components/seo/json-ld";
import { absUrl } from "@/lib/seo";

export default async function HomePage() {
  await io(); // request-time render (prices, flash sales, stock change constantly)
  const user = await getCurrentUser();
  const [banners, cats, flash, recommended, trending, best, fresh, stores, recent, live, groups] = await Promise.all([
    getBanners(),
    getCategoriesTree(),
    getFlashDeals(),
    getRecommendations(user?.id ?? null, 18),
    getProductSection("trending", 12),
    getProductSection("bestsellers", 12),
    getProductSection("new", 12),
    getFeaturedStores(6),
    user ? getRecentlyViewed(user.id, 12) : Promise.resolve([]),
    listLivestreams({ status: "LIVE", take: 4 }),
    listGroupBuys("OPEN"),
  ]);

  return (
    <div className="container-page space-y-10 py-6">
      <JsonLd
        data={[
          { "@context": "https://schema.org", "@type": "Organization", name: site.name, url: absUrl("/"), logo: absUrl("/opengraph-image"), email: site.supportEmail },
          {
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: site.name,
            url: absUrl("/"),
            potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${absUrl("/search")}?q={search_term_string}` }, "query-input": "required name=search_term_string" },
          },
        ]}
      />
      <HeroCarousel banners={banners} />

      <section aria-labelledby="cats">
        <h2 id="cats" className="sr-only">Categories</h2>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {cats.map((c) => {
            return (
              <Link key={c.id} href={`/category/${c.slug}`} className="flex flex-col items-center gap-2 rounded-xl p-3 text-center text-xs hover:bg-muted sm:text-sm">
                <span className="flex size-12 items-center justify-center rounded-full bg-primary/8 text-primary"><CategoryIcon name={c.icon} className="size-5" /></span>
                <span className="line-clamp-2">{c.name}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {flash && flash.items.length > 0 && (
        <section className="rounded-2xl border p-4 sm:p-5">
          <SectionHeader
            title={flash.name}
            href="/flash-deals"
            extra={
              <span className="inline-flex items-center gap-1.5 rounded-md bg-sale px-2 py-1 text-xs font-semibold text-white tabular-nums">
                <Zap className="size-3.5" /> Ends in <Countdown to={flash.endsAt} />
              </span>
            }
          />
          <div className="scrollbar-none -mx-4 flex gap-3 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
            {flash.items.map((p) => (
              <Link key={p.id} href={`/product/${p.slug}`} className="w-36 shrink-0 sm:w-44">
                <div className="relative aspect-square overflow-hidden rounded-lg">
                  <Img src={p.image} alt={p.name} className="size-full" />
                </div>
                <p className="mt-2 font-semibold text-sale">{peso(p.flash?.price ?? p.price)}</p>
                <p className="text-xs text-muted-foreground line-through">{peso(p.price)}</p>
                {p.stockLimit != null && (
                  <div className="mt-1.5 h-4 overflow-hidden rounded-full bg-sale/15 text-[10px] leading-4 text-sale">
                    <div className="h-full rounded-full bg-sale/80 px-2 text-white" style={{ width: `${Math.min(100, Math.max(18, (p.flashSold / p.stockLimit) * 100))}%` }}>
                      {p.flashSold >= p.stockLimit ? "Sold out" : `${p.flashSold} sold`}
                    </div>
                  </div>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}

      {live.length > 0 && (
        <section>
          <SectionHeader title="Live now" href="/live" extra={<span className="flex items-center gap-1 text-xs font-medium text-sale"><Radio className="size-3.5 animate-pulse" /> {live.length} live</span>} />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {live.map((l) => (
              <Link key={l.id} href={`/live/${l.id}`} className="group relative aspect-[3/4] overflow-hidden rounded-xl border">
                <Img src={l.coverUrl} alt={l.title} className="size-full transition group-hover:scale-[1.03]" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                <span className="absolute top-2 left-2 rounded bg-sale px-1.5 py-0.5 text-[11px] font-semibold text-white">LIVE · {compactNumber(l.viewerCount)}</span>
                <div className="absolute inset-x-0 bottom-0 p-3 text-white">
                  <p className="line-clamp-2 text-sm font-medium">{l.title}</p>
                  <p className="mt-1 text-xs text-white/80">{l.store.name}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <SectionHeader title={user ? "Recommended for you" : "Top rated"} href="/search?sort=rating" />
        <ProductGrid items={recommended} />
      </section>

      {groups.length > 0 && (
        <section>
          <SectionHeader title="Group buys" href="/group-buys" extra={<Users className="size-4 text-muted-foreground" />} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {groups.slice(0, 3).map((g) => (
              <Link key={g.id} href={`/group-buys/${g.id}`} className="flex gap-3 rounded-xl border p-3 hover:bg-muted/50">
                <Img src={g.product.images[0]?.url} alt={g.product.name} className="size-20 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-medium">{g.title}</p>
                  <p className="mt-1 text-sm"><span className="font-semibold text-sale">{peso(g.groupPrice)}</span> <span className="text-xs text-muted-foreground line-through">{peso(g.product.basePrice)}</span></p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${Math.min(100, (g._count.participants / g.minParticipants) * 100)}%` }} /></div>
                  <p className="mt-1 text-xs text-muted-foreground">{g._count.participants}/{g.minParticipants} joined · ends <Countdown to={g.deadline} /></p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <SectionHeader title="Trending now" href="/search?sort=popular" />
        <ProductRail items={trending} />
      </section>

      <section>
        <SectionHeader title="Featured stores" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {stores.map((s) => (
            <Link key={s.id} href={`/store/${s.slug}`} className="overflow-hidden rounded-xl border hover:shadow-sm">
              <div className="flex items-center gap-3 p-3">
                <Img src={s.logoUrl} alt="" className="size-12 rounded-full border" />
                <div className="min-w-0">
                  <p className="flex items-center gap-1 truncate font-medium">{s.name}{s.isOfficial && <BadgeCheck className="size-4 text-primary" />}</p>
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Stars value={s.rating} size={11} /> {s.rating.toFixed(1)} · {compactNumber(s.followerCount)} followers</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-0.5">
                {s.products.map((p) => <Img key={p.slug} src={p.images[0]?.url} alt="" className="aspect-square w-full" />)}
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <SectionHeader title="Best sellers" href="/search?sort=popular" />
        <ProductRail items={best} />
      </section>

      <section>
        <SectionHeader title="New arrivals" href="/search?sort=newest" />
        <ProductRail items={fresh} />
      </section>

      {recent.length > 0 && (
        <section>
          <SectionHeader title="Recently viewed" />
          <ProductRail items={recent} />
        </section>
      )}
    </div>
  );
}
