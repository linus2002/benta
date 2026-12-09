import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Package, Plus, Upload } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { listStoreProducts } from "@/server/seller/products";
import { EmptyState, Img, PageHeader, PaginationLinks, StatusPill } from "@/components/common/primitives";
import { ProductRowActions } from "@/components/seller/product-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Products" };

const TABS = [
  ["all", "All"], ["active", "Live"], ["draft", "Drafts"], ["pending_review", "In review"], ["rejected", "Rejected"], ["archived", "Archived"],
] as const;
const TONE = { ACTIVE: "green", DRAFT: "gray", PENDING_REVIEW: "amber", REJECTED: "red", ARCHIVED: "gray" } as const;
const LABEL = { ACTIVE: "Live", DRAFT: "Draft", PENDING_REVIEW: "In review", REJECTED: "Rejected", ARCHIVED: "Archived" } as const;

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; page?: string }> }) {
  await io();
  const ctx = await sellerPage("products", "/seller/products");
  const sp = await searchParams;
  const status = TABS.some(([k]) => k === sp.status) ? sp.status! : "all";
  const data = await listStoreProducts(ctx.store.id, { status, q: sp.q?.trim() || undefined, page: Number(sp.page) || 1 });
  const href = (o: Record<string, string | undefined>) => `/seller/products?${new URLSearchParams(Object.entries({ status, q: sp.q, ...o }).filter(([, v]) => v && v !== "all") as [string, string][])}`;
  const allCount = Object.entries(data.counts).filter(([k]) => k !== "ARCHIVED").reduce((a, [, n]) => a + n, 0);
  return (
    <div>
      <PageHeader title="Products" actions={<>
        <Button variant="outline" render={<Link href="/seller/products/import" />}><Upload /> Import CSV</Button>
        <Button render={<Link href="/seller/products/new" />}><Plus /> Add product</Button>
      </>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="scrollbar-none flex gap-1 overflow-x-auto">
          {TABS.map(([k, l]) => {
            const n = k === "all" ? allCount : data.counts[k.toUpperCase()] ?? 0;
            return <Link key={k} href={href({ status: k, page: undefined })} className={cn("shrink-0 rounded-full border px-3 py-1 text-sm", status === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>{l} <span className="opacity-70">{n}</span></Link>;
          })}
        </div>
        <form className="ml-auto flex gap-2" action="/seller/products">
          {status !== "all" && <input type="hidden" name="status" value={status} />}
          <Input name="q" defaultValue={sp.q} placeholder="Search name or SKU" className="h-9 w-56" aria-label="Search products" />
        </form>
      </div>
      {data.items.length === 0 ? (
        <EmptyState icon={Package} title={sp.q ? "No matching products" : "No products here"} description={sp.q ? "Try a different search." : "Add your first product or import a CSV."} action={<Button render={<Link href="/seller/products/new" />}><Plus /> Add product</Button>} />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="p-3">Product</th><th className="p-3">Price</th><th className="p-3">Stock</th><th className="p-3">Sold</th><th className="p-3">Status</th><th className="p-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y">
              {data.items.map((p) => {
                const stock = p.variants.filter((v) => v.isActive).reduce((a, v) => a + v.stock, 0);
                return (
                  <tr key={p.id} className="align-middle">
                    <td className="p-3">
                      <Link href={`/seller/products/${p.id}`} className="flex items-center gap-3 hover:text-primary">
                        <Img src={p.images[0]?.url} alt="" className="size-12 shrink-0 rounded-lg" />
                        <span className="min-w-0"><span className="line-clamp-2 font-medium">{p.name}</span><span className="text-xs text-muted-foreground">{p.category.name} · {p.variants.length} variant{p.variants.length === 1 ? "" : "s"}</span></span>
                      </Link>
                      {p.status === "REJECTED" && p.rejectionReason && <p className="mt-1 text-xs text-sale">Reason: {p.rejectionReason}</p>}
                    </td>
                    <td className="p-3 whitespace-nowrap">{peso(p.basePrice)}</td>
                    <td className={cn("p-3", stock === 0 && "font-medium text-sale")}>{stock}</td>
                    <td className="p-3">{p.soldCount}</td>
                    <td className="p-3"><StatusPill tone={TONE[p.status]}>{LABEL[p.status]}</StatusPill></td>
                    <td className="p-3 text-right"><ProductRowActions id={p.id} slug={p.slug} status={p.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4"><PaginationLinks page={data.page} pages={data.pages} buildHref={(n) => href({ page: String(n) })} /></div>
    </div>
  );
}
