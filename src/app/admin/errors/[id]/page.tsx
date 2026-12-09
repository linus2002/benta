import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { getError } from "@/server/monitoring/errors";
import { KeyValue, PageHeader, StatusPill } from "@/components/common/primitives";
import { ErrorStatusButtons } from "@/components/admin/risk-actions";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Error" };

export default async function ErrorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await io();
  await requireAdminPage("settings.manage");
  const e = await getError((await params).id);
  if (!e) notFound();
  return (
    <div className="space-y-4">
      <PageHeader title={e.name} description={e.message} back={{ href: "/admin/errors", label: "Errors" }} actions={<StatusPill tone={e.status === "OPEN" ? "red" : e.status === "RESOLVED" ? "green" : "gray"}>{e.status.toLowerCase()}</StatusPill>} />
      <ErrorStatusButtons id={e.id} status={e.status} />
      <section className="rounded-xl border bg-card p-4">
        <KeyValue
          items={[
            ["Source", e.source],
            ["Where", e.path ?? "—"],
            ["Events", e.count.toLocaleString()],
            ["Users affected", String(e.usersHit.length)],
            ["First seen", format(e.firstSeen, "MMM d, yyyy h:mm a")],
            ["Last seen", format(e.lastSeen, "MMM d, yyyy h:mm a")],
          ]}
        />
      </section>
      <section className="rounded-xl border bg-card p-4">
        <h2 className="mb-2 font-semibold">Latest occurrence</h2>
        <pre className="overflow-x-auto rounded-lg bg-muted p-3 text-xs">{JSON.stringify(e.lastContext, null, 2)}</pre>
      </section>
      {e.stack && (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-2 font-semibold">Stack trace</h2>
          <pre className="max-h-[480px] overflow-auto rounded-lg bg-muted p-3 text-xs leading-relaxed">{e.stack}</pre>
        </section>
      )}
    </div>
  );
}
