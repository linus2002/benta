import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { listPayoutsAdmin } from "@/server/admin/ops";
import { PageHeader, PaginationLinks, StatusPill } from "@/components/common/primitives";
import { FilterBar, Table, payoutTone } from "@/components/admin/filters";
import { PayoutActions } from "@/components/admin/row-actions";
import { peso } from "@/lib/money";
import { format } from "date-fns";
import type { PayoutStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Payouts" };
const TABS: [string, string][] = [["REQUESTED", "Requested"], ["APPROVED", "Approved"], ["PAID", "Paid"], ["REJECTED", "Rejected"], ["", "All"]];

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  await io();
  await requireAdminPage("finance.payouts");
  const sp = await searchParams;
  const status = sp.status === undefined ? "REQUESTED" : TABS.some(([s]) => s === sp.status) ? sp.status : "";
  const r = await listPayoutsAdmin({ status: (status || undefined) as PayoutStatus | undefined, page: Number(sp.page) || 1 });
  return (
    <div>
      <PageHeader title="Payouts" description="Seller and rider withdrawals. Amounts are already deducted from their balance; rejecting re-credits it." />
      <FilterBar base="/admin/payouts" current={status} q={false} tabs={TABS} />
      <Table head={["Payee", "Amount", "Send to", "Requested", "Status", ""]} empty={r.items.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No payouts here.</p>}>
        {r.items.map((p) => (
          <tr key={p.id}>
            <td className="p-3">{p.store ? <Link href={`/admin/sellers/${p.store.id}`} className="hover:underline">{p.payee}</Link> : p.riderId ? <Link href={`/admin/users/${p.riderId}`} className="hover:underline">{p.payee}</Link> : p.payee}</td>
            <td className="p-3 font-medium tabular-nums">{peso(p.amount)}</td>
            <td className="p-3 text-xs">{p.method}{p.bankName ? ` · ${p.bankName}` : ""}<br />{p.accountName} · <span className="font-mono">{p.accountNumber}</span></td>
            <td className="p-3 text-xs whitespace-nowrap">{format(p.requestedAt, "MMM d, h:mm a")}</td>
            <td className="p-3"><StatusPill tone={payoutTone[p.status]}>{p.status.toLowerCase()}</StatusPill>{p.reference && <p className="mt-1 text-xs">Ref {p.reference}</p>}{p.rejectionReason && <p className="mt-1 text-xs text-sale">{p.rejectionReason}</p>}</td>
            <td className="p-3"><PayoutActions id={p.id} status={p.status} payee={p.payee} /></td>
          </tr>
        ))}
      </Table>
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={(n) => `/admin/payouts?${new URLSearchParams({ status, page: String(n) })}`} /></div>
    </div>
  );
}
