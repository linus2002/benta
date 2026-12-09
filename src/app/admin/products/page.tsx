import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { listProductsAdmin } from "@/server/admin/ops";
import { Img, PageHeader, PaginationLinks, StatusPill } from "@/components/common/primitives";
import { FilterBar, Table } from "@/components/admin/filters";
import { peso } from "@/lib/money";
import { formatDistanceToNow } from "date-fns";
import type { ProductStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Products" };
const STATUSES: [string, string][] = [["PENDING_REVIEW", "To review"], ["ACTIVE", "Live"], ["REJECTED", "Rejected"], ["DRAFT", "Drafts"], ["ARCHIVED", "Archived"], ["", "All"]];
const tone = (s: string) => (s === "ACTIVE" ? "green" : s === "PENDING_REVIEW" ? "amber" : s === "REJECTED" ? "red" : "gray") as "green";

export default async function ProductsAdmin({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  await io();
  await requireAdminPage("catalog.moderate");
  const sp = await searchParams;
  const status = sp.status === undefined ? "PENDING_REVIEW" : STATUSES.some(([s]) => s === sp.status) ? sp.status : "";
  const r = await listProductsAdmin({ status: (status || undefined) as ProductStatus | undefined, q: sp.q, page: Number(sp.page) || 1 });
  return (
    <div>
      <PageHeader title="Products" description="New and edited listings wait here when product approval is on (Settings)." />
      <FilterBar base="/admin/products" current={status} q={sp.q ?? ""} tabs={STATUSES} />
      <Table head={["Product", "Store", "Category", "Price", "Updated", "Status"]} empty={r.items.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">Nothing here.</p>}>
        {r.items.map((p) => (
          <tr key={p.id} className="hover:bg-muted/30">
            <td className="p-3"><Link href={`/admin/products/${p.id}`} className="flex items-center gap-3 hover:underline"><Img src={p.images[0]?.url} alt="" className="size-10 shrink-0 rounded-md" /><span className="line-clamp-2">{p.name}</span></Link></td>
            <td className="p-3 text-xs"><Link href={`/admin/sellers/${p.store.id}`} className="hover:underline">{p.store.name}</Link></td>
            <td className="p-3 text-xs">{p.category.name}{p.category.requiresAuthenticity && <span className="block text-amber-700">needs authenticity proof</span>}</td>
            <td className="p-3 tabular-nums">{peso(p.basePrice)}</td>
            <td className="p-3 text-xs whitespace-nowrap">{formatDistanceToNow(p.updatedAt, { addSuffix: true })}</td>
            <td className="p-3"><StatusPill tone={tone(p.status)}>{p.status.toLowerCase().replace("_", " ")}</StatusPill></td>
          </tr>
        ))}
      </Table>
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={(n) => `/admin/products?${new URLSearchParams({ status, ...(sp.q ? { q: sp.q } : {}), page: String(n) })}`} /></div>
    </div>
  );
}
