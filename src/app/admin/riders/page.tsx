import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Bike, FileText } from "lucide-react";
import { requireAdminPage } from "@/server/auth/guards";
import { listRidersAdmin } from "@/server/admin/people";
import { EmptyState, PageHeader, StatusPill } from "@/components/common/primitives";
import { ActionButton } from "@/components/common/client";
import { ReasonButton } from "@/components/admin/admin-ui";
import { FilterBar } from "@/components/admin/filters";
import { reviewRiderAction } from "@/server/actions/admin";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Riders" };

export default async function RidersPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await io();
  await requireAdminPage("couriers.manage");
  const tab = (await searchParams).tab === "approved" ? "approved" : "pending";
  const riders = await listRidersAdmin(tab);
  return (
    <div>
      <PageHeader title="Riders" description="Approve in-house delivery riders after checking their license and vehicle documents." />
      <FilterBar base="/admin/riders" param="tab" current={tab} q={false} tabs={[["pending", "Applications"], ["approved", "Approved"]]} />
      {riders.length === 0 ? <EmptyState icon={Bike} title={tab === "pending" ? "No pending applications" : "No approved riders"} /> : (
        <ul className="space-y-3">
          {riders.map((r) => (
            <li key={r.userId} className="rounded-xl border bg-card p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link href={`/admin/users/${r.user.id}`} className="font-medium hover:underline">{r.user.name}</Link>
                  <p className="text-xs text-muted-foreground">{r.user.email} · {r.user.phone ?? "no phone"} · applied {format(r.createdAt, "MMM d, yyyy")}</p>
                  <p className="mt-1">{r.vehicleType.toLowerCase()} · plate {r.plateNumber ?? "—"} · license {r.licenseNumber ?? "—"} · area {r.serviceArea ?? "—"}</p>
                  {tab === "approved" && <p className="text-xs text-muted-foreground">{r._count.assignments} deliveries · ★ {r.rating.toFixed(1)} · {r.isOnline ? "online" : "offline"}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {tab === "pending" ? (
                    <>
                      <ActionButton size="sm" action={reviewRiderAction.bind(null, r.userId, "approve", "")} confirm={{ title: `Approve ${r.user.name}?`, description: "They'll get the Rider app and start receiving delivery offers.", confirmLabel: "Approve" }}>Approve</ActionButton>
                      <ReasonButton variant="destructive" label="Reject" title="Reject application" description="They can re-apply with corrected documents." confirmLabel="Reject" action={reviewRiderAction.bind(null, r.userId, "reject")} presets={["License photo unreadable", "License expired", "OR/CR missing", "Service area not covered yet"]} />
                    </>
                  ) : (
                    <>
                      <StatusPill tone={r.user.status === "ACTIVE" ? "green" : "red"}>{r.user.status.toLowerCase()}</StatusPill>
                      <ReasonButton variant="destructive" label="Suspend" title={`Suspend ${r.user.name}?`} confirmLabel="Suspend rider" action={reviewRiderAction.bind(null, r.userId, "suspend")} />
                    </>
                  )}
                </div>
              </div>
              {r.documents.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{r.documents.map((d, i) => <a key={d} href={d} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs hover:border-primary"><FileText className="size-3.5" /> Document {i + 1}</a>)}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
