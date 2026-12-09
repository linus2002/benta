import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { listStoresAdmin } from "@/server/admin/people";
import { PageHeader, PaginationLinks, StatusPill } from "@/components/common/primitives";
import { FilterBar, Table, storeTone } from "@/components/admin/filters";
import { format } from "date-fns";
import type { StoreStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Sellers" };
const STATUSES = ["PENDING", "ACTIVE", "SUSPENDED", "REJECTED", "CLOSED"];

export default async function SellersPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  await io();
  await requireAdminPage("sellers.manage");
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status ?? "") ? (sp.status as StoreStatus) : undefined;
  const r = await listStoresAdmin({ status, q: sp.q, page: Number(sp.page) || 1 });
  return (
    <div>
      <PageHeader title="Sellers" description="Verify new stores, suspend bad actors and set store-level commission." />
      <FilterBar base="/admin/sellers" current={status ?? ""} q={sp.q ?? ""} tabs={[["", "All"], ...STATUSES.map((s) => [s, s.toLowerCase(), r.counts[s]] as [string, string, number])]} />
      <Table head={["Store", "Owner", "Location", "Products", "Orders", "Docs", "Applied", "Status"]} empty={r.items.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No stores match.</p>}>
        {r.items.map((s) => (
          <tr key={s.id} className="hover:bg-muted/30">
            <td className="p-3"><Link href={`/admin/sellers/${s.id}`} className="font-medium hover:underline">{s.name}</Link>{s.isOfficial && <span className="ml-1.5 text-[10px] text-primary uppercase">official</span>}</td>
            <td className="p-3 text-xs">{s.owner.name}<br /><span className="text-muted-foreground">{s.owner.email}</span></td>
            <td className="p-3 text-xs">{[s.city, s.province].filter(Boolean).join(", ") || "—"}</td>
            <td className="p-3 tabular-nums">{s._count.products}</td>
            <td className="p-3 tabular-nums">{s._count.orders}</td>
            <td className="p-3 tabular-nums">{s._count.storeDocs}</td>
            <td className="p-3 text-xs whitespace-nowrap">{format(s.createdAt, "MMM d, yyyy")}</td>
            <td className="p-3"><StatusPill tone={storeTone(s.status)}>{s.status.toLowerCase()}</StatusPill></td>
          </tr>
        ))}
      </Table>
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={(p) => `/admin/sellers?${new URLSearchParams({ ...(status ? { status } : {}), ...(sp.q ? { q: sp.q } : {}), page: String(p) })}`} /></div>
    </div>
  );
}
