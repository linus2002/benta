import Link from "next/link";
import { BadgeCheck, MapPin, Zap } from "lucide-react";
import { Img, RatingLine } from "@/components/common/primitives";
import { peso, discountPercent } from "@/lib/money";
import type { ProductCard as Card } from "@/server/catalog/service";
import { cn } from "@/lib/utils";

export function ProductCard({ p, className }: { p: Card; className?: string }) {
  const price = p.flash?.price ?? p.price;
  const was = p.flash ? p.price : p.compareAtPrice;
  const pct = discountPercent(price, was);
  return (
    <Link
      href={`/product/${p.slug}`}
      className={cn("group flex flex-col overflow-hidden rounded-xl border bg-card transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 outline-none", className)}
    >
      <div className="relative aspect-square overflow-hidden">
        <Img src={p.image} alt={p.name} className="size-full transition duration-300 group-hover:scale-[1.03]" />
        {pct > 0 && <span className="absolute top-2 left-2 rounded-md bg-sale px-1.5 py-0.5 text-xs font-semibold text-white">-{pct}%</span>}
        {p.flash && (
          <span className="absolute top-2 right-2 inline-flex items-center gap-0.5 rounded-md bg-foreground/85 px-1.5 py-0.5 text-[11px] font-medium text-background">
            <Zap className="size-3" /> Flash
          </span>
        )}
        {!p.inStock && <span className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-center text-xs text-white">Out of stock</span>}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <p className="line-clamp-2 min-h-10 text-sm leading-5">
          {p.isOfficial && <BadgeCheck className="mr-1 inline size-4 -translate-y-px text-primary" aria-label="Official store" />}
          {p.name}
        </p>
        <div className="mt-auto flex items-baseline gap-1.5">
          <span className={cn("font-semibold", pct > 0 && "text-sale")}>{peso(price)}</span>
          {pct > 0 && <span className="text-xs text-muted-foreground line-through">{peso(was!)}</span>}
        </div>
        <RatingLine rating={p.rating} count={p.ratingCount} sold={p.soldCount} />
        {p.location && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <MapPin className="size-3" /> {p.location}
          </span>
        )}
      </div>
    </Link>
  );
}

export function ProductGrid({ items, className }: { items: Card[]; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6", className)}>
      {items.map((p) => (
        <ProductCard key={p.id} p={p} />
      ))}
    </div>
  );
}

export function ProductRail({ items }: { items: Card[] }) {
  return (
    <div className="scrollbar-none -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
      {items.map((p) => (
        <ProductCard key={p.id} p={p} className="w-40 shrink-0 snap-start sm:w-48" />
      ))}
    </div>
  );
}

export function ProductGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="overflow-hidden rounded-xl border">
          <div className="aspect-square animate-pulse bg-muted" />
          <div className="space-y-2 p-3">
            <div className="h-3 animate-pulse rounded bg-muted" />
            <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
            <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
