import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { BadgeCheck, MapPin, ShieldCheck, Store, Truck, Users, RotateCcw } from "lucide-react";
import { alsoBought, getProductBySlug, recordProductView, relatedProducts, moreFromStore } from "@/server/catalog/service";
import { listProductReviews, reviewHighlights } from "@/server/reviews/service";
import { isWishlisted, isFollowing, getPriceWatch } from "@/server/engagement/service";
import { flashPrice } from "@/server/promotions/pricing";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { Gallery } from "@/components/product/gallery";
import { BuyBox, type BuyVariant } from "@/components/product/buy-box";
import { AskQuestion, ChatSellerButton, FollowStoreButton, HelpfulButton, ReportButton } from "@/components/product/product-interactions";
import { ProductRail } from "@/components/product/product-card";
import { AddToCollection } from "@/components/account/collection-forms";
import { Img, KeyValue, PaginationLinks, SectionHeader, Stars } from "@/components/common/primitives";
import { Countdown } from "@/components/common/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { compactNumber, peso } from "@/lib/money";
import { formatDistanceToNow } from "date-fns";
import { cn } from "@/lib/utils";
import { io } from "next/cache";
import { JsonLd } from "@/components/seo/json-ld";
import { absUrl, metaDescription } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ rpage?: string; rstar?: string; rmedia?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await io();
  const p = await getProductBySlug((await params).slug);
  if (!p) return { title: "Product not found", robots: { index: false } };
  const price = Math.min(...p.variants.map((v) => v.price), p.basePrice);
  const description = metaDescription(`${peso(price)} · ${p.store.name}. ${p.description}`);
  const images = p.images.slice(0, 4).map((i) => ({ url: absUrl(i.url), alt: p.name }));
  return {
    title: p.name,
    description,
    alternates: { canonical: `/product/${p.slug}` },
    openGraph: { title: p.name, description, url: `/product/${p.slug}`, images },
    twitter: { card: "summary_large_image", title: p.name, description, images: images.map((i) => i.url) },
  };
}

/** schema.org Product + breadcrumbs: lets Google show price, stock and stars in results. */
function productJsonLd(product: NonNullable<Awaited<ReturnType<typeof getProductBySlug>>>, crumbs: { slug: string; name: string }[]) {
  const url = absUrl(`/product/${product.slug}`);
  const prices = product.variants.map((v) => (product.flash ? flashPrice(v.price, product.flash.discountBps) : v.price));
  const inStock = product.variants.some((v) => v.stock > 0);
  const toPeso = (c: number) => (c / 100).toFixed(2);
  const low = prices.length ? Math.min(...prices) : product.basePrice;
  const high = prices.length ? Math.max(...prices) : product.basePrice;
  return [
    {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      description: metaDescription(product.description, product.name),
      image: product.images.map((i) => absUrl(i.url)),
      url,
      sku: product.variants[0]?.sku ?? product.id,
      ...(product.brand ? { brand: { "@type": "Brand", name: product.brand.name } } : {}),
      category: crumbs.map((c) => c.name).join(" > "),
      itemCondition: `https://schema.org/${product.condition === "NEW" ? "NewCondition" : "UsedCondition"}`,
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "PHP",
        lowPrice: toPeso(low),
        highPrice: toPeso(high),
        offerCount: Math.max(1, prices.length),
        availability: `https://schema.org/${inStock ? "InStock" : "OutOfStock"}`,
        url,
        seller: { "@type": "Organization", name: product.store.name, url: absUrl(`/store/${product.store.slug}`) },
      },
      ...(product.ratingCount > 0
        ? { aggregateRating: { "@type": "AggregateRating", ratingValue: product.rating.toFixed(1), reviewCount: product.ratingCount, bestRating: 5, worstRating: 1 } }
        : {}),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { name: "Home", url: absUrl("/") },
        ...crumbs.map((c) => ({ name: c.name, url: absUrl(`/category/${c.slug}`) })),
        { name: product.name, url },
      ].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.url })),
    },
  ];
}

const CONDITION_LABEL: Record<string, string> = { NEW: "Brand new", USED_LIKE_NEW: "Used – like new", USED_GOOD: "Used – good", USED_FAIR: "Used – fair" };

export default async function ProductPage({ params, searchParams }: Props) {
  await io(); // request-time render (prices, flash sales, stock change constantly)
  const { slug } = await params;
  const sp = await searchParams;
  const product = await getProductBySlug(slug);
  if (!product) notFound();
  const user = await getCurrentUser();
  const here = `/product/${slug}`;

  const rpage = Math.max(1, Number(sp.rpage) || 1);
  const rstar = [1, 2, 3, 4, 5].includes(Number(sp.rstar)) ? Number(sp.rstar) : undefined;
  const rmedia = sp.rmedia === "1";

  const [reviews, highlights, related, fromStore, questions, wish, follow, watch, groupBuy, collections, boughtWith] = await Promise.all([
    listProductReviews(product.id, { page: rpage, rating: rstar, withMedia: rmedia, viewerId: user?.id }),
    reviewHighlights(product.id),
    relatedProducts(product.id, product.categoryId),
    moreFromStore(product.storeId, product.id),
    db.productQuestion.findMany({
      where: { productId: product.id, OR: [{ answer: { not: null } }, ...(user ? [{ askerId: user.id }] : [])] },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: { asker: { select: { name: true } } },
    }),
    user ? isWishlisted(user.id, product.id) : false,
    user ? isFollowing(user.id, product.storeId) : false,
    user ? getPriceWatch(user.id, product.id) : null,
    db.groupBuy.findFirst({ where: { productId: product.id, status: "OPEN", deadline: { gt: new Date() } }, include: { _count: { select: { participants: true } } } }),
    user ? db.collection.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, title: true, items: { where: { productId: product.id }, select: { productId: true } } } }) : [],
    alsoBought([product.id], 12),
  ]);

  // Count the view after the response streams (don't block rendering).
  after(() => recordProductView(product.id, user?.id ?? null).catch(() => {}));

  const flash = product.flash;
  const variants: BuyVariant[] = product.variants.map((v) => ({
    id: v.id,
    name: v.name,
    options: (v.options ?? {}) as Record<string, string>,
    price: flash ? flashPrice(v.price, flash.discountBps) : v.price,
    compareAtPrice: flash ? v.price : v.compareAtPrice,
    stock: v.stock,
    imageUrl: v.imageUrl,
  }));
  const crumbs = [product.category.parent?.parent, product.category.parent, product.category].filter(Boolean) as { slug: string; name: string }[];
  const authentic = product.authenticity?.status === "VERIFIED";
  const store = product.store;

  return (
    <div className="container-page space-y-8 py-6">
      <JsonLd data={productJsonLd(product, crumbs)} />
      <nav className="text-sm text-muted-foreground" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-foreground">Home</Link>
        {crumbs.map((c) => (
          <span key={c.slug}>
            <span className="mx-1.5">/</span>
            <Link href={`/category/${c.slug}`} className="hover:text-foreground">{c.name}</Link>
          </span>
        ))}
      </nav>

      <section className="grid gap-8 rounded-2xl border bg-card p-4 md:grid-cols-[minmax(0,420px)_1fr] md:p-6">
        <Gallery images={product.images} name={product.name} videoUrl={product.videoUrl} />
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {store.isOfficial && <Badge><BadgeCheck /> Official store</Badge>}
              {authentic && <Badge variant="secondary" className="bg-success/10 text-success"><ShieldCheck /> Authenticity verified</Badge>}
              {product.condition !== "NEW" && <Badge variant="outline">{CONDITION_LABEL[product.condition]}</Badge>}
            </div>
            <h1 className="text-xl font-semibold leading-snug sm:text-2xl">{product.name}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {product.ratingCount > 0 ? (
                <a href="#reviews" className="flex items-center gap-1.5 hover:text-foreground">
                  <span className="font-medium text-foreground underline underline-offset-2">{product.rating.toFixed(1)}</span>
                  <Stars value={product.rating} />
                  <span>({compactNumber(product.ratingCount)} ratings)</span>
                </a>
              ) : <span>No ratings yet</span>}
              <span>{compactNumber(product.soldCount)} sold</span>
              {product.brand && <span>Brand: <Link href={`/search?brand=${product.brand.slug}`} className="text-primary hover:underline">{product.brand.name}</Link></span>}
            </div>
          </div>

          {flash && (
            <div className="flex items-center justify-between rounded-lg bg-gradient-to-r from-sale to-orange-500 px-4 py-2 text-sm text-white">
              <span className="font-semibold">⚡ Flash sale</span>
              <span>Ends in <Countdown to={flash.endsAt} className="font-mono font-semibold tabular-nums" /></span>
            </div>
          )}

          <BuyBox
            productId={product.id}
            productSlug={product.slug}
            options={product.options.map((o) => ({ name: o.name, values: o.values }))}
            variants={variants}
            isFlash={!!flash}
            loggedIn={!!user}
            wishlisted={wish}
            watch={watch ? { targetPrice: watch.targetPrice } : null}
          />

          <div className="grid gap-2 rounded-xl border p-3 text-sm sm:grid-cols-2">
            <p className="flex items-start gap-2"><Truck className="mt-0.5 size-4 text-primary" /> <span>Ships from <b className="font-medium">{[store.city, store.province].filter(Boolean).join(", ") || "Philippines"}</b>. Rates shown at checkout.</span></p>
            <p className="flex items-start gap-2"><RotateCcw className="mt-0.5 size-4 text-primary" /> <span>7-day returns for items not as described.</span></p>
            {product.warranty && <p className="flex items-start gap-2"><ShieldCheck className="mt-0.5 size-4 text-primary" /> <span>Warranty: {product.warranty}</span></p>}
          </div>

          {groupBuy && (
            <Link href={`/group-buys/${groupBuy.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/5 p-3 text-sm hover:bg-primary/10">
              <span className="flex items-center gap-2"><Users className="size-4 text-primary" /> Group buy: save more when {groupBuy.minParticipants} people join ({groupBuy._count.participants} joined)</span>
              <span className="font-medium text-primary">Join →</span>
            </Link>
          )}

          <div className="flex justify-between">
            <AddToCollection productId={product.id} loggedIn={!!user} next={here} collections={collections.map((c) => ({ id: c.id, title: c.title, has: c.items.length > 0 }))} />
            <ReportButton targetType="PRODUCT" targetId={product.id} loggedIn={!!user} label="Report listing" />
          </div>
        </div>
      </section>

      {/* Store card */}
      <section className="flex flex-col gap-4 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center">
        <Link href={`/store/${store.slug}`} className="flex items-center gap-3">
          <Avatar className="size-14"><AvatarImage src={store.logoUrl ?? undefined} alt="" /><AvatarFallback>{store.name[0]}</AvatarFallback></Avatar>
          <div>
            <p className="flex items-center gap-1 font-medium">{store.name}{store.isOfficial && <BadgeCheck className="size-4 text-primary" />}</p>
            <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3" />{[store.city, store.province].filter(Boolean).join(", ")}</p>
          </div>
        </Link>
        <div className="flex gap-2">
          <ChatSellerButton storeId={store.id} productId={product.id} loggedIn={!!user} next={here} isOwner={user?.id === store.ownerId} />
          <Link href={`/store/${store.slug}`} className={buttonVariants({ variant: "outline", size: "sm" })}><Store /> View shop</Link>
          <FollowStoreButton storeId={store.id} following={follow} loggedIn={!!user} next={here} />
        </div>
        <KeyValue
          className="text-xs sm:ml-auto sm:grid-cols-[auto_auto_auto_auto]"
          items={[
            ["Rating", `${store.rating.toFixed(1)} (${compactNumber(store.ratingCount)})`],
            ["Products", store._count.products],
            ["Followers", compactNumber(store.followerCount)],
            ["Response rate", `${Math.round(store.responseRate * 100)}%`],
          ]}
        />
      </section>

      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="space-y-8">
          {product.specs.length > 0 && (
            <section className="rounded-2xl border bg-card p-5">
              <h2 className="mb-4 font-semibold">Specifications</h2>
              <KeyValue items={product.specs.map((s) => [s.label, s.value])} />
            </section>
          )}
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="mb-4 font-semibold">Description</h2>
            <div className="text-sm leading-relaxed whitespace-pre-line">{product.description}</div>
          </section>

          {/* Reviews */}
          <section id="reviews" className="scroll-mt-24 rounded-2xl border bg-card p-5">
            <h2 className="mb-4 font-semibold">Ratings &amp; reviews</h2>
            <div className="mb-5 flex flex-col gap-5 rounded-xl bg-surface p-4 sm:flex-row sm:items-center">
              <div className="text-center sm:w-36">
                <p className="text-4xl font-semibold">{product.rating.toFixed(1)}</p>
                <Stars value={product.rating} size={16} />
                <p className="mt-1 text-xs text-muted-foreground">{product.ratingCount} ratings</p>
              </div>
              <div className="flex-1 space-y-1">
                {reviews.distribution.map((d) => {
                  const total = reviews.distribution.reduce((a, x) => a + x.count, 0) || 1;
                  return (
                    <div key={d.rating} className="flex items-center gap-2 text-xs">
                      <span className="w-3">{d.rating}</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full bg-rating" style={{ width: `${(d.count / total) * 100}%` }} /></div>
                      <span className="w-8 text-right text-muted-foreground">{d.count}</span>
                    </div>
                  );
                })}
              </div>
              {(highlights.positives.length > 0 || highlights.negatives.length > 0) && (
                <div className="space-y-2 text-xs sm:w-56">
                  <p className="font-medium">Buyers mention</p>
                  <div className="flex flex-wrap gap-1">
                    {highlights.positives.map((h) => <span key={h.w} className="rounded-full bg-success/10 px-2 py-0.5 text-success">{h.w} ({h.n})</span>)}
                    {highlights.negatives.map((h) => <span key={h.w} className="rounded-full bg-sale/10 px-2 py-0.5 text-sale">{h.w} ({h.n})</span>)}
                  </div>
                </div>
              )}
            </div>
            <div className="mb-4 flex flex-wrap gap-1.5">
              {[undefined, 5, 4, 3, 2, 1].map((r) => (
                <Link key={r ?? "all"} scroll={false} href={`${here}?${new URLSearchParams({ ...(r ? { rstar: String(r) } : {}), ...(rmedia ? { rmedia: "1" } : {}) })}#reviews`}
                  className={cn("rounded-full border px-3 py-1 text-xs", rstar === r ? "border-primary bg-primary/5 text-primary" : "hover:border-foreground/40")}>
                  {r ? `${r} star` : "All"}
                </Link>
              ))}
              <Link scroll={false} href={`${here}?${new URLSearchParams({ ...(rstar ? { rstar: String(rstar) } : {}), ...(rmedia ? {} : { rmedia: "1" }) })}#reviews`}
                className={cn("rounded-full border px-3 py-1 text-xs", rmedia ? "border-primary bg-primary/5 text-primary" : "hover:border-foreground/40")}>
                With photos
              </Link>
            </div>
            {reviews.items.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No reviews yet{rstar || rmedia ? " for this filter" : ""}. Reviews come from verified purchases only.</p>
            ) : (
              <ul className="divide-y">
                {reviews.items.map((r) => (
                  <li key={r.id} className="space-y-2 py-4">
                    <div className="flex items-center gap-2">
                      <Avatar className="size-7"><AvatarImage src={r.user.avatarUrl ?? undefined} alt="" /><AvatarFallback className="text-xs">{r.user.name[0]}</AvatarFallback></Avatar>
                      <div>
                        <p className="text-sm font-medium">{r.user.name.replace(/(?<=^.).+(?=.$)/, (m) => "*".repeat(Math.min(m.length, 5)))}</p>
                        <p className="text-xs text-muted-foreground"><Stars value={r.rating} size={11} /> · {r.orderItem.variantName} · {formatDistanceToNow(r.createdAt, { addSuffix: true })}</p>
                      </div>
                    </div>
                    {r.body && <p className="text-sm whitespace-pre-line">{r.body}</p>}
                    {r.media.length > 0 && (
                      <div className="flex gap-2">
                        {r.media.map((m) => <a key={m} href={m} target="_blank" rel="noreferrer"><Img src={m} alt="Review photo" className="size-20 rounded-lg" /></a>)}
                      </div>
                    )}
                    {r.sellerReply && (
                      <div className="rounded-lg bg-muted p-3 text-sm"><p className="mb-1 text-xs font-medium text-muted-foreground">Seller response</p>{r.sellerReply}</div>
                    )}
                    <div className="flex items-center gap-2">
                      <HelpfulButton reviewId={r.id} count={r.helpfulCount} voted={Array.isArray(r.votes) && r.votes.length > 0} loggedIn={!!user} />
                      <ReportButton targetType="REVIEW" targetId={r.id} loggedIn={!!user} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <PaginationLinks page={reviews.page} pages={reviews.pages} buildHref={(p) => `${here}?${new URLSearchParams({ rpage: String(p), ...(rstar ? { rstar: String(rstar) } : {}), ...(rmedia ? { rmedia: "1" } : {}) })}#reviews`} />
          </section>

          {/* Q&A */}
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="mb-4 font-semibold">Questions &amp; answers</h2>
            <AskQuestion productId={product.id} loggedIn={!!user} next={here} />
            {questions.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">No questions yet. Be the first to ask.</p>
            ) : (
              <ul className="mt-4 divide-y">
                {questions.map((q) => (
                  <li key={q.id} className="space-y-1 py-3 text-sm">
                    <p><span className="font-medium">Q:</span> {q.question}</p>
                    {q.answer ? <p className="text-muted-foreground"><span className="font-medium text-foreground">A:</span> {q.answer}</p> : <p className="text-xs text-muted-foreground">Waiting for the seller to answer…</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-4">
          {fromStore.length > 0 && (
            <section className="rounded-2xl border bg-card p-4">
              <h2 className="mb-3 text-sm font-semibold">More from {store.name}</h2>
              <ul className="space-y-3">
                {fromStore.map((p) => (
                  <li key={p.id}>
                    <Link href={`/product/${p.slug}`} className="flex gap-3 hover:text-primary">
                      <Img src={p.image} alt="" className="size-16 shrink-0 rounded-lg" />
                      <span className="min-w-0">
                        <span className="line-clamp-2 text-sm">{p.name}</span>
                        <span className="text-sm font-semibold">{peso(p.flash?.price ?? p.price)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>

      {boughtWith.length > 0 && (
        <section>
          <SectionHeader title="Customers also bought" />
          <ProductRail items={boughtWith} />
        </section>
      )}

      {related.length > 0 && (
        <section>
          <SectionHeader title="You may also like" href={`/category/${product.category.slug}`} />
          <ProductRail items={related} />
        </section>
      )}
    </div>
  );
}
