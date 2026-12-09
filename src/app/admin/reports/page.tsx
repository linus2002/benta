import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Flag } from "lucide-react";
import { requireUserPage, hasAdminPermission } from "@/server/auth/guards";
import { redirect } from "next/navigation";
import { listReports } from "@/server/admin/platform";
import { EmptyState, PageHeader, PaginationLinks, StatusPill } from "@/components/common/primitives";
import { FilterBar } from "@/components/admin/filters";
import { ReportActions } from "@/components/admin/toggles";
import { formatDistanceToNow } from "date-fns";
import type { ReportStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Reports & fraud" };
const TABS: [string, string][] = [["", "Open"], ["fraud", "Fraud"], ["ACTIONED", "Actioned"], ["DISMISSED", "Dismissed"]];

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ view?: string; page?: string }> }) {
  await io();
  const me = await requireUserPage("/admin/reports");
  const canModerate = hasAdminPermission(me, "content.moderate");
  const canFraud = hasAdminPermission(me, "fraud.manage");
  if (!canModerate && !canFraud) redirect("/admin/forbidden");
  const sp = await searchParams;
  const view = TABS.some(([v]) => v === sp.view) ? sp.view! : canModerate ? "" : "fraud";
  if (view !== "fraud" && !canModerate) redirect("/admin/reports?view=fraud");
  const r = await listReports({ fraud: view === "fraud", status: view === "ACTIONED" || view === "DISMISSED" ? (view as ReportStatus) : undefined, page: Number(sp.page) || 1 });
  const open = view === "" || view === "fraud";
  return (
    <div>
      <PageHeader title="Reports & fraud" description="User reports on listings, stores, accounts, reviews, posts and messages. Taking action closes every open report on the same target." />
      <FilterBar base="/admin/reports" param="view" current={view} q={false} tabs={canModerate ? TABS : [["fraud", "Fraud"]]} />
      {r.items.length === 0 ? <EmptyState icon={Flag} title="Nothing to review" /> : (
        <ul className="space-y-2">
          {r.items.map((x) => (
            <li key={x.id} className="rounded-xl border bg-card p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2"><StatusPill tone="gray">{x.targetType.toLowerCase()}</StatusPill>{x.isFraud && <StatusPill tone="red">fraud</StatusPill>}<span className="font-medium">{x.reason}</span></p>
                  <p className="mt-1">{x.target.href ? <Link href={x.target.href} className="hover:underline">{x.target.label}</Link> : x.target.label}{x.target.state ? <span className="ml-2 text-xs text-muted-foreground">({x.target.state.toLowerCase()})</span> : null}</p>
                  {x.details && <p className="mt-1 text-muted-foreground">“{x.details}”</p>}
                  <p className="mt-1 text-xs text-muted-foreground">by {x.reporter.name} · {formatDistanceToNow(x.createdAt, { addSuffix: true })} · {x.status.toLowerCase()}</p>
                  {x.resolution && <p className="mt-1 text-xs">Resolution: {x.resolution}</p>}
                </div>
                {open && <ReportActions id={x.id} status={x.status} target={x.targetType} />}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={(n) => `/admin/reports?${new URLSearchParams({ ...(view ? { view } : {}), page: String(n) })}`} /></div>
    </div>
  );
}
