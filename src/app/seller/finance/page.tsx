import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { sellerPage } from "@/server/seller/page";
import { storeBalance, storeLedger, storePayouts } from "@/server/seller/store";
import { getSetting } from "@/server/settings";
import { EmptyState, PageHeader, PaginationLinks, StatCard, StatusPill } from "@/components/common/primitives";
import { PayoutForm } from "@/components/seller/settings-forms";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Finance" };

const TYPE_LABEL: Record<string, string> = { ORDER_EARNING: "Order earning", COMMISSION: "Commission", REFUND_DEBIT: "Refund", PAYOUT: "Payout", ADJUSTMENT: "Adjustment", DELIVERY_EARNING: "Delivery" };
const PAYOUT_TONE = { REQUESTED: "amber", APPROVED: "blue", PAID: "green", REJECTED: "red" } as const;
const mask = (s: string) => (s.length > 4 ? `•••• ${s.slice(-4)}` : s);

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await io();
  const ctx = await sellerPage("finance", "/seller/finance");
  const page = Math.max(1, Number((await searchParams).page) || 1);
  const [bal, ledger, payouts, min] = await Promise.all([storeBalance(ctx.store.id), storeLedger(ctx.store.id, page), storePayouts(ctx.store.id), getSetting("payouts.minimumAmount")]);
  const open = payouts.find((p) => p.status === "REQUESTED" || p.status === "APPROVED");
  return (
    <div className="space-y-6">
      <PageHeader title="Finance" description="Earnings are credited when an order is completed, minus the platform commission." />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Available balance" value={peso(bal.available)} tone="good" />
        <StatCard label="Pending (open orders)" value={peso(bal.pending)} hint="Credited once buyers confirm receipt" />
        <StatCard label="Paid out (last 50)" value={peso(payouts.filter((p) => p.status === "PAID").reduce((a, p) => a + p.amount, 0))} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <section className="rounded-xl border bg-card">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">Transactions</h2>
          {ledger.items.length === 0 ? <EmptyState title="No transactions yet" description="Completed orders will show up here." className="border-0" /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground"><tr><th className="p-3">Date</th><th className="p-3">Type</th><th className="p-3">Details</th><th className="p-3 text-right">Amount</th></tr></thead>
                <tbody className="divide-y">
                  {ledger.items.map((e) => (
                    <tr key={e.id}>
                      <td className="whitespace-nowrap p-3 text-xs">{format(e.createdAt, "MMM d, yyyy h:mm a")}</td>
                      <td className="p-3">{TYPE_LABEL[e.type] ?? e.type}</td>
                      <td className="p-3 text-xs text-muted-foreground">{e.order ? <Link className="hover:underline" href={`/seller/orders/${e.order.id}`}>#{e.order.number}</Link> : null} {e.note}</td>
                      <td className={cn("p-3 text-right tabular-nums", e.amount < 0 ? "text-destructive" : "text-emerald-600")}>{e.amount < 0 ? "−" : "+"}{peso(Math.abs(e.amount))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="p-3"><PaginationLinks page={ledger.page} pages={ledger.pages} buildHref={(p) => `/seller/finance?page=${p}`} /></div>
            </div>
          )}
        </section>
        <div className="space-y-4">
          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-3 text-sm font-semibold">Withdraw</h2>
            {open ? <p className="text-sm text-muted-foreground">Your payout of {peso(open.amount)} is {open.status.toLowerCase()}. You can request another once it&apos;s processed.</p>
              : bal.available < min ? <p className="text-sm text-muted-foreground">You need at least {peso(min)} available to request a payout.</p>
              : <PayoutForm max={bal.available} min={min} />}
          </section>
          <section className="rounded-xl border bg-card">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">Payout history</h2>
            {payouts.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No payouts yet.</p> : (
              <ul className="divide-y text-sm">
                {payouts.map((p) => (
                  <li key={p.id} className="flex items-start justify-between gap-2 p-3">
                    <div><p className="font-medium tabular-nums">{peso(p.amount)}</p><p className="text-xs text-muted-foreground">{p.method}{p.bankName ? ` · ${p.bankName}` : ""} · {mask(p.accountNumber)} · {format(p.requestedAt, "MMM d")}</p>
                      {p.reference && <p className="text-xs">Ref {p.reference}</p>}{p.rejectionReason && <p className="text-xs text-destructive">{p.rejectionReason}</p>}</div>
                    <StatusPill tone={PAYOUT_TONE[p.status]}>{p.status.toLowerCase()}</StatusPill>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
