import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Bug } from "lucide-react";
import { requireAdminPage } from "@/server/auth/guards";
import { listErrors } from "@/server/monitoring/errors";
import { EmptyState, PageHeader, PaginationLinks, StatusPill } from "@/components/common/primitives";
import { FilterBar } from "@/components/admin/filters";
import { formatDistanceToNow } from "date-fns";

export const metadata: Metadata = { title: "Errors" };
const STATUSES = ["OPEN", "RESOLVED", "IGNORED"] as const;

export default async function ErrorsPage({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  await io();
  await requireAdminPage("settings.manage");
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status) ?? "OPEN";
  const r = await listErrors({ status, page: Number(sp.page) || 1 });
  return (
    <div>
      <PageHeader title="Errors" description={`Crashes from pages, server actions, background jobs and shoppers' browsers, grouped by cause. ${r.last24h} open error type${r.last24h === 1 ? "" : "s"} seen in the last 24 hours.`} />
      <FilterBar base="/admin/errors" current={status === "OPEN" ? "" : status} q={false} tabs={[["", "Open"], ["RESOLVED", "Resolved"], ["IGNORED", "Ignored"]]} />
      {r.items.length === 0 ? (
        <EmptyState icon={Bug} title={status === "OPEN" ? "No open errors" : "Nothing here"} description={status === "OPEN" ? "New crashes show up here and alert admins." : undefined} />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {r.items.map((e) => (
            <li key={e.id}>
              <Link href={`/admin/errors/${e.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 p-4 text-sm hover:bg-muted/40">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2"><StatusPill tone={e.source === "client" ? "blue" : e.source === "job" ? "amber" : "red"}>{e.source}</StatusPill><span className="truncate font-medium">{e.name}: {e.message}</span></p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{e.path ?? "—"} · first seen {formatDistanceToNow(e.firstSeen, { addSuffix: true })}</p>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <p><span className="font-semibold text-foreground tabular-nums">{e.count.toLocaleString()}</span> event{e.count === 1 ? "" : "s"} · {e.usersHit.length} user{e.usersHit.length === 1 ? "" : "s"}</p>
                  <p>last {formatDistanceToNow(e.lastSeen, { addSuffix: true })}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={(n) => `/admin/errors?${new URLSearchParams({ ...(status !== "OPEN" ? { status } : {}), page: String(n) })}`} /></div>
    </div>
  );
}
