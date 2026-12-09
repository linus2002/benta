import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Boxes } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { listInventory } from "@/server/seller/products";
import { EmptyState, Img, PageHeader, PaginationLinks } from "@/components/common/primitives";
import { StockEditor } from "@/components/seller/stock-editor";
import { Input } from "@/components/ui/input";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Inventory" };

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ filter?: string; q?: string; page?: string }> }) {
  await io();
  const ctx = await sellerPage("products", "/seller/inventory");
  const sp = await searchParams;
  const filter = sp.filter === "low" || sp.filter === "out" ? sp.filter : "all";
  const data = await listInventory(ctx.store.id, { filter, q: sp.q?.trim() || undefined, page: Number(sp.page) || 1 });
  const href = (o: Record<string, string | undefined>) => `/seller/inventory?${new URLSearchParams(Object.entries({ filter, q: sp.q, ...o }).filter(([, v]) => v && v !== "all") as [string, string][])}`;
  return (
    <div>
      <PageHeader title="Inventory" description="Stock changes are logged. Buyers watching a sold-out item are notified when you restock." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {([["all", "All variants"], ["low", "Low stock"], ["out", "Out of stock"]] as const).map(([k, l]) => (
          <Link key={k} href={href({ filter: k, page: undefined })} className={cn("rounded-full border px-3 py-1 text-sm", filter === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>{l}</Link>
        ))}
        <form className="ml-auto" action="/seller/inventory">
          {filter !== "all" && <input type="hidden" name="filter" value={filter} />}
          <Input name="q" defaultValue={sp.q} placeholder="Product, SKU or barcode" className="h-9 w-60" aria-label="Search inventory" />
        </form>
      </div>
      {data.items.length === 0 ? <EmptyState icon={Boxes} title="Nothing to show" description={filter === "low" ? "No variants are running low." : undefined} /> : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="p-3">Product / variant</th><th className="p-3">SKU</th><th className="p-3">Price</th><th className="p-3">Reserved</th><th className="p-3">Available</th></tr>
            </thead>
            <tbody className="divide-y">
              {data.items.map((v) => (
                <tr key={v.id}>
                  <td className="p-3">
                    <Link href={`/seller/products/${v.product.id}`} className="flex items-center gap-3 hover:text-primary">
                      <Img src={v.imageUrl ?? v.product.images[0]?.url} alt="" className="size-10 shrink-0 rounded" />
                      <span className="min-w-0"><span className="line-clamp-1">{v.product.name}</span><span className="text-xs text-muted-foreground">{v.name}</span></span>
                    </Link>
                  </td>
                  <td className="p-3 font-mono text-xs">{v.sku}{v.barcode && <span className="block text-muted-foreground">{v.barcode}</span>}</td>
                  <td className="p-3 whitespace-nowrap">{peso(v.price)}</td>
                  <td className="p-3 text-muted-foreground">{v.reserved}</td>
                  <td className="p-3"><StockEditor variantId={v.id} stock={v.stock} low={v.stock > 0 && v.stock <= v.product.lowStockThreshold} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4"><PaginationLinks page={data.page} pages={data.pages} buildHref={(n) => href({ page: String(n) })} /></div>
    </div>
  );
}
