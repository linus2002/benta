import type { Metadata } from "next";
import Link from "next/link";
import { Gift } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { db } from "@/server/db";
import { EmptyState, PageHeader } from "@/components/common/primitives";
import { Progress } from "@/components/ui/progress";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Loyalty" };

const TIER_STYLE: Record<string, string> = { BRONZE: "bg-orange-100 text-orange-800", SILVER: "bg-slate-200 text-slate-800", GOLD: "bg-amber-100 text-amber-800", PLATINUM: "bg-cyan-100 text-cyan-900" };

export default async function LoyaltyPage() {
  const user = await requireUserPage("/account/loyalty");
  const accounts = await db.loyaltyAccount.findMany({
    where: { userId: user.id },
    orderBy: { lifetimePoints: "desc" },
    include: { store: { select: { name: true, slug: true, loyaltyProgram: true } }, transactions: { orderBy: { createdAt: "desc" }, take: 5 } },
  });
  return (
    <div>
      <PageHeader title="Store loyalty" description="Earn points on every completed order. Higher tiers unlock automatic discounts at checkout." />
      {accounts.length === 0 ? (
        <EmptyState icon={Gift} title="No loyalty memberships yet" description="Complete an order from a store with a loyalty program to start earning." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {accounts.map((a) => {
            const p = a.store.loyaltyProgram;
            const tiers = p ? [["SILVER", p.silverThreshold], ["GOLD", p.goldThreshold], ["PLATINUM", p.platinumThreshold]] as const : [];
            const next = tiers.find(([, t]) => a.lifetimePoints < t);
            const disc = (p?.tierDiscountBps ?? {}) as Record<string, number>;
            return (
              <div key={a.id} className="space-y-3 rounded-xl border bg-card p-4 text-sm">
                <div className="flex items-center justify-between">
                  <Link href={`/store/${a.store.slug}`} className="font-medium hover:text-primary">{a.store.name}</Link>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TIER_STYLE[a.tier]}`}>{a.tier}</span>
                </div>
                <p><span className="text-2xl font-semibold">{a.points.toLocaleString()}</span> points <span className="text-muted-foreground">· {a.lifetimePoints.toLocaleString()} lifetime</span></p>
                {disc[a.tier] ? <p className="text-success">{disc[a.tier] / 100}% member discount applied automatically at checkout</p> : null}
                {next && (
                  <div>
                    <Progress value={(a.lifetimePoints / next[1]) * 100} className="h-1.5" />
                    <p className="mt-1 text-xs text-muted-foreground">{(next[1] - a.lifetimePoints).toLocaleString()} more points to {next[0]}{disc[next[0]] ? ` (${disc[next[0]] / 100}% off)` : ""}</p>
                  </div>
                )}
                {a.transactions.length > 0 && (
                  <ul className="space-y-1 border-t pt-2 text-xs text-muted-foreground">
                    {a.transactions.map((t) => <li key={t.id} className="flex justify-between"><span>{t.reason.toLowerCase()} · {format(t.createdAt, "MMM d")}</span><span className={t.points >= 0 ? "text-success" : "text-sale"}>{t.points >= 0 ? "+" : ""}{t.points}</span></li>)}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
