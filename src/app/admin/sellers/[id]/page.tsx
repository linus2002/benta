import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { ExternalLink, FileText } from "lucide-react";
import { requireAdminPage } from "@/server/auth/guards";
import { getStoreAdmin } from "@/server/admin/people";
import { listAuditLogs } from "@/server/admin/platform";
import { Img, KeyValue, PageHeader, StatusPill } from "@/components/common/primitives";
import { ActionButton } from "@/components/common/client";
import { ReasonButton } from "@/components/admin/admin-ui";
import { StoreFlagsForm } from "@/components/admin/store-flags-form";
import { Button } from "@/components/ui/button";
import { reviewStoreAction } from "@/server/actions/admin";
import { storeTone } from "@/components/admin/filters";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Store review" };

export default async function StoreReview({ params }: { params: Promise<{ id: string }> }) {
  await io();
  await requireAdminPage("sellers.manage");
  const { id } = await params;
  const [s, log] = await Promise.all([getStoreAdmin(id), listAuditLogs({ entityId: id })]);
  if (!s) notFound();
  return (
    <div className="space-y-4">
      <PageHeader title={s.name} description={`/${s.slug} · applied ${format(s.createdAt, "MMM d, yyyy")}`} back={{ href: "/admin/sellers", label: "Sellers" }} actions={
        <>
          <StatusPill tone={storeTone(s.status)}>{s.status.toLowerCase()}</StatusPill>
          {(s.status === "PENDING" || s.status === "REJECTED") && <ActionButton size="sm" action={reviewStoreAction.bind(null, s.id, "approve", "")} confirm={{ title: `Approve ${s.name}?`, description: "The store and its approved products go live, and the owner is notified.", confirmLabel: "Approve" }}>Approve</ActionButton>}
          {s.status === "PENDING" && <ReasonButton variant="destructive" label="Reject" title="Reject application" description="Sent to the applicant." confirmLabel="Reject" action={reviewStoreAction.bind(null, s.id, "reject")} presets={["Documents unreadable or expired", "Business name doesn't match documents", "Prohibited products", "Duplicate store"]} />}
          {s.status === "ACTIVE" && <ReasonButton variant="destructive" label="Suspend" title={`Suspend ${s.name}?`} description="Listings are hidden immediately." confirmLabel="Suspend store" action={reviewStoreAction.bind(null, s.id, "suspend")} presets={["Counterfeit items reported", "Repeated late shipments", "Policy violation"]} />}
          {s.status === "SUSPENDED" && <ReasonButton label="Reinstate" title="Reinstate store" minLength={0} confirmLabel="Reinstate" action={reviewStoreAction.bind(null, s.id, "reinstate")} />}
          {s.status === "ACTIVE" && <Button size="sm" variant="outline" render={<Link href={`/store/${s.slug}`} target="_blank" />}><ExternalLink /> Storefront</Button>}
        </>
      } />
      {s.suspendedReason && s.status !== "ACTIVE" && <p className="rounded-lg bg-sale/10 px-3 py-2 text-sm text-sale">Reason on file: {s.suspendedReason}</p>}
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <section className="rounded-xl border bg-card p-4">
            <div className="mb-4 flex items-center gap-3"><Img src={s.logoUrl} alt="" className="size-14 rounded-xl" /><p className="text-sm text-muted-foreground">{s.description ?? "No description."}</p></div>
            <KeyValue items={[
              ["Owner", <Link key="o" href={`/admin/users/${s.owner.id}`} className="hover:underline">{s.owner.name} · {s.owner.email}</Link>], ["Owner phone", s.owner.phone ?? "—"],
              ["Business type", s.businessType?.toLowerCase().replace("_", " ") ?? "—"], ["Registered name", s.businessName ?? "—"], ["TIN", s.taxId ?? "—"],
              ["Pickup address", [s.businessAddress, s.city, s.province].filter(Boolean).join(", ") || "—"],
              ["Verified", s.verifiedAt ? format(s.verifiedAt, "MMM d, yyyy") : "—"],
              ["Activity", `${s._count.products} products · ${s._count.orders} orders · ${s._count.followers} followers · ★ ${s.rating.toFixed(1)} (${s.ratingCount})`],
              ["Staff", s.staff.length ? s.staff.map((x) => x.user.name).join(", ") : "—"],
            ]} />
          </section>
          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-3 text-sm font-semibold">Verification documents</h2>
            {s.storeDocs.length === 0 ? <p className="text-sm text-muted-foreground">None uploaded.</p> : (
              <ul className="grid gap-2 sm:grid-cols-2">{s.storeDocs.map((d) => <li key={d.id}><a href={d.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm hover:border-primary"><FileText className="size-4 text-muted-foreground" /> {d.kind} · {format(d.createdAt, "MMM d")}</a></li>)}</ul>
            )}
            <p className="mt-2 text-xs text-muted-foreground">Documents are private: only the owner and admins can open them.</p>
          </section>
        </div>
        <div className="space-y-4">
          <section className="rounded-xl border bg-card p-4"><h2 className="mb-3 text-sm font-semibold">Store settings</h2><StoreFlagsForm storeId={s.id} isOfficial={s.isOfficial} commissionBps={s.commissionBps} /></section>
          <section className="rounded-xl border bg-card p-4">
            <h2 className="mb-2 text-sm font-semibold">History</h2>
            {log.items.length === 0 ? <p className="text-sm text-muted-foreground">No admin actions yet.</p> : <ul className="space-y-2 text-xs">{log.items.map((l) => <li key={l.id}><span className="font-mono">{l.action}</span> · {l.actor?.name ?? "system"} · {format(l.createdAt, "MMM d, h:mm a")}</li>)}</ul>}
          </section>
        </div>
      </div>
    </div>
  );
}
