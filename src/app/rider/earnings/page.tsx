import type { Metadata } from "next";
import { io } from "next/cache";
import { riderPage } from "@/server/rider/page";
import { riderEarnings } from "@/server/shipping/service";
import { getSetting } from "@/server/settings";
import { StatCard, StatusPill } from "@/components/common/primitives";
import { PayoutForm } from "@/components/seller/settings-forms";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Earnings" };
const TONE = { REQUESTED: "amber", APPROVED: "blue", PAID: "green", REJECTED: "red" } as const;

export default async function EarningsPage() {
  await io();
  const { user } = await riderPage("/rider/earnings");
  const [e, min] = await Promise.all([riderEarnings(user.id), getSetting("payouts.minimumAmount")]);
  const open = e.payouts.find((p) => p.status === "REQUESTED" || p.status === "APPROVED");
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Earnings</h1>
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Today" value={peso(e.today.amount)} hint={`${e.today.count} deliveries`} />
        <StatCard label="Last 7 days" value={peso(e.week.amount)} hint={`${e.week.count} deliveries`} />
      </div>
      <section className="rounded-xl border bg-card p-4">
        <p className="text-sm text-muted-foreground">Available balance</p>
        <p className="mb-3 text-2xl font-semibold tabular-nums">{peso(e.balance)}</p>
        {open ? <p className="text-sm text-muted-foreground">Payout of {peso(open.amount)} is {open.status.toLowerCase()}.</p>
          : e.balance < min ? <p className="text-sm text-muted-foreground">You can cash out once you have at least {peso(min)}.</p>
          : <PayoutForm kind="rider" max={e.balance} min={min} />}
      </section>
      <section className="rounded-xl border bg-card">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">Activity</h2>
        {e.entries.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Completed deliveries will show up here.</p> : (
          <ul className="divide-y text-sm">
            {e.entries.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                <div><p>{x.note ?? x.type}</p><p className="text-xs text-muted-foreground">{format(x.createdAt, "MMM d, h:mm a")}</p></div>
                <span className={cn("tabular-nums", x.amount < 0 ? "text-destructive" : "text-success")}>{x.amount < 0 ? "−" : "+"}{peso(Math.abs(x.amount))}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {e.payouts.length > 0 && (
        <section className="rounded-xl border bg-card">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">Payouts</h2>
          <ul className="divide-y text-sm">{e.payouts.map((p) => <li key={p.id} className="flex items-center justify-between px-4 py-2.5"><span className="tabular-nums">{peso(p.amount)} <span className="text-xs text-muted-foreground">· {p.method} · {format(p.requestedAt, "MMM d")}</span></span><StatusPill tone={TONE[p.status]}>{p.status.toLowerCase()}</StatusPill></li>)}</ul>
        </section>
      )}
    </div>
  );
}
