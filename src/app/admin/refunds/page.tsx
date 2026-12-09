import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { listRefunds } from "@/server/admin/ops";
import { PageHeader, PaginationLinks, StatusPill } from "@/components/common/primitives";
import { FilterBar, Table } from "@/components/admin/filters";
import { RefundActions } from "@/components/admin/row-actions";
import { peso } from "@/lib/money";
import { format } from "date-fns";
import type { RefundStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Refunds" };
const TABS: [string, string][] = [["FAILED", "Failed"], ["PENDING", "Pending (COD)"], ["PROCESSING", "Processing"], ["COMPLETED", "Completed"], ["", "All"]];

export default async function RefundsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  await io();
  await requireAdminPage("finance.refunds");
  const sp = await searchParams;
  const status = TABS.some(([s]) => s === sp.status) ? sp.status! : "";
  const r = await listRefunds({ status: (status || undefined) as RefundStatus | undefined, page: Number(sp.page) || 1 });
  return (
    <div>
      <PageHeader title="Refunds" description="E-wallet/card refunds go back through the payment provider automatically. COD refunds are sent manually by finance; failed provider refunds can be retried." />
      <FilterBar base="/admin/refunds" current={status} q={false} tabs={TABS} />
      <Table head={["Order", "Buyer", "Amount", "Method", "Reason", "Created", "Status", ""]} empty={r.items.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No refunds here.</p>}>
        {r.items.map((x) => (
          <tr key={x.id}>
            <td className="p-3"><Link href={`/admin/orders/${x.order.id}`} className="hover:underline">{x.order.number}</Link></td>
            <td className="p-3 text-xs">{x.order.buyer.name}<br /><span className="text-muted-foreground">{x.order.buyer.email}</span></td>
            <td className="p-3 tabular-nums">{peso(x.amount)}</td>
            <td className="p-3 text-xs">{x.payment?.method ?? "—"} · {x.payment?.provider ?? ""}</td>
            <td className="p-3 text-xs">{x.reason}</td>
            <td className="p-3 text-xs whitespace-nowrap">{format(x.createdAt, "MMM d, h:mm a")}</td>
            <td className="p-3"><StatusPill tone={x.status === "COMPLETED" ? "green" : x.status === "FAILED" ? "red" : "amber"}>{x.status.toLowerCase()}</StatusPill>{x.providerRef && <p className="mt-1 font-mono text-[10px]">{x.providerRef}</p>}</td>
            <td className="p-3"><RefundActions id={x.id} status={x.status} cod={x.payment?.method === "COD"} /></td>
          </tr>
        ))}
      </Table>
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={(n) => `/admin/refunds?${new URLSearchParams({ status, page: String(n) })}`} /></div>
    </div>
  );
}
