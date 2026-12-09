import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { listPayments } from "@/server/admin/ops";
import { PageHeader, PaginationLinks, StatusPill } from "@/components/common/primitives";
import { FilterBar, Table } from "@/components/admin/filters";
import { peso } from "@/lib/money";
import { format } from "date-fns";
import type { PaymentStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Payments" };
const STATUSES = ["PENDING", "AUTHORIZED", "PAID", "FAILED", "EXPIRED", "PARTIALLY_REFUNDED", "REFUNDED"];
const tone = (s: string) => (s === "PAID" ? "green" : s === "PENDING" ? "amber" : s.includes("REFUNDED") ? "blue" : "red") as "green";

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  await io();
  await requireAdminPage("finance.view");
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status ?? "") ? (sp.status as PaymentStatus) : undefined;
  const r = await listPayments({ status, q: sp.q, page: Number(sp.page) || 1 });
  const sum = (s: string) => r.sums.find((x) => x.status === s);
  return (
    <div>
      <PageHeader title="Payments" description="One payment per checkout (may cover several store orders). Search by payment id, provider reference or buyer email." />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {["PAID", "PENDING", "REFUNDED"].map((s) => <div key={s} className="rounded-xl border bg-card p-3 text-sm"><p className="text-xs text-muted-foreground">{s.toLowerCase()}</p><p className="font-semibold tabular-nums">{peso(sum(s)?._sum.amount ?? 0)}</p><p className="text-xs text-muted-foreground">{sum(s)?._count ?? 0} payments</p></div>)}
      </div>
      <FilterBar base="/admin/payments" current={status ?? ""} q={sp.q ?? ""} tabs={[["", "All"], ...STATUSES.map((s) => [s, s.toLowerCase().replace("_", " ")] as [string, string])]} />
      <Table head={["Payment", "Buyer", "Orders", "Method", "Amount", "Created", "Status"]} empty={r.items.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No payments match.</p>}>
        {r.items.map((p) => (
          <tr key={p.id}>
            <td className="p-3 font-mono text-xs">{p.id}<br /><span className="text-muted-foreground">{p.providerRef ?? ""}</span></td>
            <td className="p-3 text-xs">{p.checkout.user.name}<br /><span className="text-muted-foreground">{p.checkout.user.email}</span></td>
            <td className="p-3 text-xs">{p.checkout.orders.map((o) => <Link key={o.id} href={`/admin/orders/${o.id}`} className="block hover:underline">{o.number}</Link>)}</td>
            <td className="p-3 text-xs">{p.method} · {p.provider}</td>
            <td className="p-3 tabular-nums">{peso(p.amount)}{p.refundedAmount ? <span className="block text-xs text-muted-foreground">−{peso(p.refundedAmount)} refunded</span> : null}</td>
            <td className="p-3 text-xs whitespace-nowrap">{format(p.createdAt, "MMM d, h:mm a")}</td>
            <td className="p-3"><StatusPill tone={tone(p.status)}>{p.status.toLowerCase().replace("_", " ")}</StatusPill>{p.failureReason && <p className="mt-1 text-xs text-sale">{p.failureReason}</p>}</td>
          </tr>
        ))}
      </Table>
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={(n) => `/admin/payments?${new URLSearchParams({ ...(status ? { status } : {}), ...(sp.q ? { q: sp.q } : {}), page: String(n) })}`} /></div>
    </div>
  );
}
