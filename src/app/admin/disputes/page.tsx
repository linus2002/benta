import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Gavel } from "lucide-react";
import { requireAdminPage } from "@/server/auth/guards";
import { listDisputes } from "@/server/admin/ops";
import { EmptyState, PageHeader, PaginationLinks, StatusPill, orderTone } from "@/components/common/primitives";
import { FilterBar } from "@/components/admin/filters";
import { peso } from "@/lib/money";
import { formatDistanceToNow } from "date-fns";
import type { DisputeStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Disputes" };
const TABS: [string, string][] = [["", "Open"], ["RESOLVED_BUYER", "Buyer won"], ["RESOLVED_SELLER", "Seller won"], ["CLOSED", "Closed"]];

export default async function DisputesPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  await io();
  await requireAdminPage("disputes.manage");
  const sp = await searchParams;
  const status = TABS.some(([s]) => s && s === sp.status) ? (sp.status as DisputeStatus) : undefined;
  const r = await listDisputes({ status, page: Number(sp.page) || 1 });
  return (
    <div>
      <PageHeader title="Disputes" description="Oldest first. Open one to see the full order and decide." />
      <FilterBar base="/admin/disputes" current={status ?? ""} q={false} tabs={TABS} />
      {r.items.length === 0 ? <EmptyState icon={Gavel} title="No disputes here" /> : (
        <ul className="space-y-2">
          {r.items.map((d) => (
            <li key={d.id}>
              <Link href={`/admin/orders/${d.order.id}#dispute`} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm hover:border-primary">
                <div className="min-w-0 flex-1"><p className="font-medium">{d.reason}</p><p className="line-clamp-1 text-muted-foreground">{d.details}</p><p className="text-xs text-muted-foreground">{d.order.number} · {d.order.store.name} · by {d.openedBy.name} · {formatDistanceToNow(d.createdAt, { addSuffix: true })}</p></div>
                <span className="tabular-nums">{peso(d.order.total)}</span>
                <StatusPill tone={orderTone(d.order.status)}>{d.order.status.toLowerCase().replaceAll("_", " ")}</StatusPill>
                <StatusPill tone={d.status === "OPEN" ? "red" : d.status === "UNDER_REVIEW" ? "amber" : "gray"}>{d.status.toLowerCase().replace("_", " ")}</StatusPill>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={(n) => `/admin/disputes?${new URLSearchParams({ ...(status ? { status } : {}), page: String(n) })}`} /></div>
    </div>
  );
}
