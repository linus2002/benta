import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { ShieldAlert } from "lucide-react";
import { requireAdminPage } from "@/server/auth/guards";
import { listRiskOrders } from "@/server/fraud/service";
import { RISK_THRESHOLDS } from "@/server/fraud/rules";
import { ORDER_STATUS_LABEL } from "@/server/orders/state";
import { PAYMENT_METHOD_LABEL } from "@/lib/integrations/payments/types";
import { EmptyState, PageHeader, PaginationLinks, StatusPill } from "@/components/common/primitives";
import { FilterBar } from "@/components/admin/filters";
import { RiskActions } from "@/components/admin/risk-actions";
import { peso } from "@/lib/money";
import { formatDistanceToNow } from "date-fns";

export const metadata: Metadata = { title: "Order risk" };

export default async function RiskPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  await io();
  await requireAdminPage("fraud.manage");
  const sp = await searchParams;
  const tab = sp.tab === "reviewed" ? "reviewed" : "open";
  const r = await listRiskOrders({ tab, page: Number(sp.page) || 1 });
  return (
    <div>
      <PageHeader
        title="Order risk"
        description={`Orders are scored when placed (medium from ${RISK_THRESHOLDS.MEDIUM}, high from ${RISK_THRESHOLDS.HIGH}). Scores never block a sale; sellers see a "confirm first" warning on flagged COD orders.`}
      />
      <FilterBar base="/admin/risk" param="tab" current={tab === "open" ? "" : "reviewed"} q={false} tabs={[["", "To review"], ["reviewed", "Reviewed"]]} />
      {r.items.length === 0 ? (
        <EmptyState icon={ShieldAlert} title={tab === "open" ? "No flagged orders" : "Nothing reviewed yet"} description={tab === "open" ? "Medium and high-risk orders appear here for a quick check." : undefined} />
      ) : (
        <ul className="space-y-2">
          {r.items.map((o) => (
            <li key={o.id} className="rounded-xl border bg-card p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <StatusPill tone={o.riskLevel === "HIGH" ? "red" : "amber"}>{o.riskLevel.toLowerCase()} · {o.riskScore}</StatusPill>
                    <Link href={`/admin/orders/${o.id}`} className="font-mono font-medium hover:underline">{o.number}</Link>
                    <span>{peso(o.total)} · {PAYMENT_METHOD_LABEL[o.checkout.paymentMethod]}</span>
                    <StatusPill tone="gray">{ORDER_STATUS_LABEL[o.status]}</StatusPill>
                    {o.riskDecision && <StatusPill tone={o.riskDecision === "CLEARED" ? "green" : "red"}>{o.riskDecision.toLowerCase()}</StatusPill>}
                  </p>
                  <p className="text-muted-foreground">
                    Buyer <Link href={`/admin/users/${o.buyer.id}`} className="font-medium text-foreground hover:underline">{o.buyer.name}</Link> ({o.buyer.email}{o.buyer.status !== "ACTIVE" ? `, ${o.buyer.status.toLowerCase()}` : ""}) · {o.store.name} · {formatDistanceToNow(o.createdAt, { addSuffix: true })}
                  </p>
                  <ul className="list-disc pl-5 text-xs">
                    {o.riskReasons.map((x) => <li key={x.code + x.label}>{x.label} <span className="text-muted-foreground">(+{x.points})</span></li>)}
                  </ul>
                </div>
                {tab === "open" && <RiskActions orderId={o.id} cancellable={["PENDING_PAYMENT", "TO_PROCESS", "READY_TO_SHIP"].includes(o.status)} />}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={(n) => `/admin/risk?${new URLSearchParams({ ...(tab === "reviewed" ? { tab } : {}), page: String(n) })}`} /></div>
    </div>
  );
}
