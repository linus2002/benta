import Link from "next/link";
import { SlidersHorizontal, Star } from "lucide-react";
import { searchProducts, searchFacets, type SearchParams } from "@/server/catalog/service";
import { ProductGrid } from "@/components/product/product-card";
import { EmptyState, NativeSelect, PaginationLinks } from "@/components/common/primitives";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { pageParam } from "@/lib/validation";

export type RawSearch = Record<string, string | string[] | undefined>;

const SORTS = [
  ["relevance", "Relevance"],
  ["popular", "Top sales"],
  ["newest", "Newest"],
  ["rating", "Top rated"],
  ["price_asc", "Price: low to high"],
  ["price_desc", "Price: high to low"],
] as const;

const CONDITIONS = [
  ["NEW", "Brand new"],
  ["USED_LIKE_NEW", "Used – like new"],
  ["USED_GOOD", "Used – good"],
  ["USED_FAIR", "Used – fair"],
] as const;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const many = (v: string | string[] | undefined) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const pesoParam = (v: string | undefined) => {
  const n = Number(v);
  return v && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : undefined;
};

/** Normalise query-string → typed search params (untrusted input). */
export function parseSearch(raw: RawSearch): SearchParams {
  const sort = one(raw.sort);
  const rating = Number(one(raw.rating));
  const cond = one(raw.condition);
  return {
    q: one(raw.q)?.slice(0, 100),
    category: one(raw.category)?.slice(0, 80),
    brand: many(raw.brand).slice(0, 20),
    minPrice: pesoParam(one(raw.min)),
    maxPrice: pesoParam(one(raw.max)),
    rating: rating >= 1 && rating <= 5 ? rating : undefined,
    location: one(raw.location)?.slice(0, 80),
    condition: CONDITIONS.some(([c]) => c === cond) ? cond : undefined,
    sort: SORTS.some(([s]) => s === sort) ? (sort as SearchParams["sort"]) : undefined,
    page: pageParam.parse(one(raw.page)),
  };
}

function hrefWith(base: string, raw: RawSearch, patch: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) for (const x of many(v)) sp.append(k, x);
  for (const [k, v] of Object.entries(patch)) {
    sp.delete(k);
    if (v != null) sp.set(k, v);
  }
  const s = sp.toString();
  return s ? `${base}?${s}` : base;
}

/**
 * Product listing with filter sidebar (plain GET form — works without JS) and pagination.
 * `fixed` pins a filter (e.g. category on /category/[slug], store on /store/[slug]).
 */
export async function Listing({ basePath, raw, fixed = {} }: { basePath: string; raw: RawSearch; fixed?: Partial<SearchParams> }) {
  const params = { ...parseSearch(raw), ...fixed };
  const [result, facets] = await Promise.all([searchProducts(params), searchFacets({ q: params.q, category: params.category })]);
  const minPeso = one(raw.min) ?? "";
  const maxPeso = one(raw.max) ?? "";
  const activeBrands = new Set(params.brand);

  const filters = (
    <form method="get" action={basePath} className="space-y-6 text-sm">
      {params.q && <input type="hidden" name="q" value={params.q} />}
      {params.sort && <input type="hidden" name="sort" value={params.sort} />}
      {!fixed.category && params.category && <input type="hidden" name="category" value={params.category} />}

      <fieldset>
        <legend className="mb-2 font-medium">Price range (₱)</legend>
        <div className="flex items-center gap-2">
          <Input name="min" type="number" min={0} step="1" placeholder="Min" defaultValue={minPeso} aria-label="Minimum price" />
          <span className="text-muted-foreground">–</span>
          <Input name="max" type="number" min={0} step="1" placeholder="Max" defaultValue={maxPeso} aria-label="Maximum price" />
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 font-medium">Rating</legend>
        <div className="space-y-1.5">
          {[5, 4, 3].map((r) => (
            <label key={r} className="flex cursor-pointer items-center gap-2">
              <input type="radio" name="rating" value={r} defaultChecked={params.rating === r} className="accent-primary" />
              <span className="flex items-center gap-1">{r}<Star className="size-3.5 fill-rating text-rating" />{r < 5 && " & up"}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {facets.brands.length > 0 && (
        <fieldset>
          <legend className="mb-2 font-medium">Brand</legend>
          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {facets.brands.map((b) => (
              <label key={b.slug} className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" name="brand" value={b.slug} defaultChecked={activeBrands.has(b.slug)} className="accent-primary" />
                {b.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {facets.provinces.length > 0 && (
        <fieldset>
          <legend className="mb-2 font-medium">Ships from</legend>
          <NativeSelect name="location" defaultValue={params.location ?? ""} aria-label="Ships from">
            <option value="">Anywhere</option>
            {facets.provinces.map((p) => <option key={p} value={p}>{p}</option>)}
          </NativeSelect>
        </fieldset>
      )}

      <fieldset>
        <legend className="mb-2 font-medium">Condition</legend>
        <NativeSelect name="condition" defaultValue={params.condition ?? ""} aria-label="Condition">
          <option value="">Any</option>
          {CONDITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </NativeSelect>
      </fieldset>

      <div className="flex gap-2">
        <Button type="submit" className="flex-1">Apply</Button>
        <Link href={hrefWith(basePath, {}, { q: params.q })} className={buttonVariants({ variant: "outline" })}>Reset</Link>
      </div>
    </form>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <aside className="hidden lg:block">
        <div className="sticky top-24 rounded-xl border bg-card p-4">{filters}</div>
      </aside>

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {result.total.toLocaleString()} {result.total === 1 ? "result" : "results"}
            {params.q && <> for <span className="font-medium text-foreground">“{params.q}”</span></>}
          </p>
          <div className="flex items-center gap-2">
            <details className="lg:hidden">
              <summary className={buttonVariants({ variant: "outline", size: "sm" }) + " cursor-pointer list-none"}>
                <SlidersHorizontal /> Filters
              </summary>
              <div className="absolute inset-x-4 z-30 mt-2 rounded-xl border bg-card p-4 shadow-lg">{filters}</div>
            </details>
            <nav className="flex flex-wrap gap-1" aria-label="Sort">
              {SORTS.map(([v, l]) => {
                const active = (params.sort ?? "relevance") === v;
                return (
                  <Link
                    key={v}
                    href={hrefWith(basePath, raw, { sort: v === "relevance" ? undefined : v, page: undefined })}
                    className={buttonVariants({ variant: active ? "default" : "ghost", size: "sm" })}
                    aria-current={active ? "true" : undefined}
                  >
                    {l}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        {result.correctedQuery && params.q && (
          <p className="mb-4 rounded-lg bg-muted px-3 py-2 text-sm">
            No exact matches for <span className="font-medium">“{params.q}”</span>. Showing results for{" "}
            <Link href={hrefWith(basePath, raw, { q: result.correctedQuery, page: undefined })} className="font-semibold text-primary hover:underline">“{result.correctedQuery}”</Link>.
          </p>
        )}

        {result.items.length ? (
          <>
            <ProductGrid items={result.items} className="lg:grid-cols-4 xl:grid-cols-5" />
            <PaginationLinks page={result.page} pages={result.pages} buildHref={(p) => hrefWith(basePath, raw, { page: p === 1 ? undefined : String(p) })} />
          </>
        ) : (
          <EmptyState
            title="No products match"
            description="Try a different keyword, or remove some filters."
            action={<Link href={basePath} className={buttonVariants({ variant: "outline" })}>Clear filters</Link>}
          />
        )}
      </section>
    </div>
  );
}
