import type { Metadata } from "next";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { listAuditLogs } from "@/server/admin/platform";
import { PageHeader, PaginationLinks, NativeSelect } from "@/components/common/primitives";
import { Table } from "@/components/admin/filters";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ action?: string; entityType?: string; actor?: string; entityId?: string; page?: string }> }) {
  await io();
  await requireAdminPage("audit.view");
  const sp = await searchParams;
  const r = await listAuditLogs({ action: sp.action, entityType: sp.entityType, actor: sp.actor, entityId: sp.entityId, page: Number(sp.page) || 1 });
  const keep = Object.fromEntries(Object.entries({ action: sp.action, entityType: sp.entityType, actor: sp.actor, entityId: sp.entityId }).filter(([, v]) => v)) as Record<string, string>;
  return (
    <div>
      <PageHeader title="Audit log" description={`${r.total.toLocaleString()} entries. Every admin, seller and payment action that changes state is recorded with actor and IP.`} />
      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_180px_1fr_auto]" role="search">
        <Input name="action" defaultValue={sp.action} placeholder="Action prefix, e.g. payout." aria-label="Action" />
        <NativeSelect name="entityType" defaultValue={sp.entityType ?? ""} aria-label="Entity type"><option value="">Any entity</option>{r.entityTypes.map((t) => <option key={t} value={t}>{t}</option>)}</NativeSelect>
        <Input name="actor" defaultValue={sp.actor} placeholder="Actor email" aria-label="Actor email" />
        <Button type="submit" variant="outline">Filter</Button>
      </form>
      <Table head={["When", "Actor", "Action", "Entity", "Details", "IP"]} empty={r.items.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No entries.</p>}>
        {r.items.map((l) => (
          <tr key={l.id} className="align-top">
            <td className="p-3 text-xs whitespace-nowrap">{format(l.createdAt, "MMM d, HH:mm:ss")}</td>
            <td className="p-3 text-xs">{l.actor ? <>{l.actor.name}<br /><span className="text-muted-foreground">{l.actor.email}</span></> : "system"}</td>
            <td className="p-3 font-mono text-xs">{l.action}</td>
            <td className="p-3 text-xs">{l.entityType}<br /><a href={`/admin/audit?entityId=${l.entityId ?? ""}`} className="font-mono text-[10px] text-muted-foreground hover:underline">{l.entityId}</a></td>
            <td className="max-w-xs p-3"><code className="block truncate text-[11px] text-muted-foreground" title={JSON.stringify(l.metadata)}>{JSON.stringify(l.metadata) === "{}" ? "" : JSON.stringify(l.metadata)}</code></td>
            <td className="p-3 font-mono text-[11px]">{l.ip ?? ""}</td>
          </tr>
        ))}
      </Table>
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={(n) => `/admin/audit?${new URLSearchParams({ ...keep, page: String(n) })}`} /></div>
    </div>
  );
}
