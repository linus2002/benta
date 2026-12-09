import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { getUserAdmin } from "@/server/admin/people";
import { listAuditLogs } from "@/server/admin/platform";
import { KeyValue, PageHeader, StatusPill, orderTone } from "@/components/common/primitives";
import { ReasonButton } from "@/components/admin/admin-ui";
import { setUserStatusAction } from "@/server/actions/admin";
import { peso } from "@/lib/money";
import { format } from "date-fns";
import { db } from "@/server/db";
import { linkedAccounts } from "@/server/fraud/service";

export const metadata: Metadata = { title: "User" };

export default async function UserDetail({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const me = await requireAdminPage("users.manage");
  const { id } = await params;
  const [u, log, links] = await Promise.all([getUserAdmin(id), listAuditLogs({ entityId: id }), linkedAccounts(id)]);
  if (!u) notFound();
  const linkedIds = [...new Set([...links.byAddress, ...links.byIp])];
  const linked = linkedIds.length
    ? await db.user.findMany({ where: { id: { in: linkedIds } }, select: { id: true, name: true, email: true, status: true, createdAt: true }, take: 30 })
    : [];
  const self = u.id === me.id;
  return (
    <div className="space-y-4">
      <PageHeader title={u.name} description={u.email} back={{ href: "/admin/users", label: "Users" }} actions={
        <>
          <StatusPill tone={u.status === "ACTIVE" ? "green" : "red"}>{u.status.toLowerCase()}</StatusPill>
          {!self && u.status === "ACTIVE" && <ReasonButton variant="destructive" label="Suspend" title={`Suspend ${u.name}?`} description="They'll be signed out everywhere and can't sign in until reinstated." confirmLabel="Suspend account" action={setUserStatusAction.bind(null, u.id, "SUSPENDED")} presets={["Fraudulent orders", "Abusive messages", "Fake reviews", "Chargeback abuse"]} />}
          {!self && u.status === "SUSPENDED" && <ReasonButton variant="destructive" label="Ban" title={`Ban ${u.name}?`} confirmLabel="Ban permanently" action={setUserStatusAction.bind(null, u.id, "BANNED")} />}
          {!self && u.status !== "ACTIVE" && <ReasonButton label="Reinstate" title="Reinstate account" description="The note is sent to the user." minLength={0} confirmLabel="Reinstate" action={setUserStatusAction.bind(null, u.id, "ACTIVE")} />}
        </>
      } />
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border bg-card p-4">
          <KeyValue items={[
            ["Phone", u.phone ?? "—"], ["Roles", u.roles.join(", ").toLowerCase()], ["Admin role", u.adminMembership?.role.name ?? "—"],
            ["Email verified", u.emailVerified ? format(u.emailVerified, "MMM d, yyyy") : "No"], ["Joined", format(u.createdAt, "MMM d, yyyy")],
            ["Last seen", u.lastSeenAt ? format(u.lastSeenAt, "MMM d, h:mm a") : "—"], ["Rider", u.riderProfile ? `${u.riderProfile.isApproved ? "approved" : "pending"} · ${u.riderProfile.serviceArea ?? ""}` : "—"],
            ["Activity", `${u._count.orders} orders · ${u._count.reviews} reviews · ${u._count.disputesOpened} disputes · ${u._count.reportsFiled} reports filed`],
            ["Demo account", u.isDemo ? "Yes" : "No"],
          ]} />
          {u.ownedStores.length > 0 && <div className="mt-3 text-sm"><p className="mb-1 font-medium">Stores</p>{u.ownedStores.map((s) => <Link key={s.id} href={`/admin/sellers/${s.id}`} className="mr-3 hover:underline">{s.name} <span className="text-xs text-muted-foreground">({s.status.toLowerCase()})</span></Link>)}</div>}
        </section>
        <section className="rounded-xl border bg-card">
          <h2 className="border-b px-4 py-3 text-sm font-semibold">Recent orders</h2>
          {u.orders.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No orders.</p> : (
            <ul className="divide-y text-sm">{u.orders.map((o) => <li key={o.id} className="flex items-center justify-between gap-2 px-4 py-2"><Link href={`/admin/orders/${o.id}`} className="hover:underline">{o.number}</Link><span className="tabular-nums">{peso(o.total)}</span><StatusPill tone={orderTone(o.status)}>{o.status.toLowerCase().replaceAll("_", " ")}</StatusPill></li>)}</ul>
          )}
        </section>
      </div>
      <section className="rounded-xl border bg-card">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">Linked accounts <span className="font-normal text-muted-foreground">(same delivery phone/address, or same public network in the last 30 days)</span></h2>
        {linked.length === 0 ? <p className="p-4 text-sm text-muted-foreground">None found.</p> : (
          <ul className="divide-y text-sm">
            {linked.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2 px-4 py-2">
                <Link href={`/admin/users/${l.id}`} className="font-medium hover:underline">{l.name}</Link>
                <span className="text-muted-foreground">{l.email}</span>
                {links.byAddress.includes(l.id) && <StatusPill tone="amber">address/phone</StatusPill>}
                {links.byIp.includes(l.id) && <StatusPill tone="gray">network</StatusPill>}
                {l.status !== "ACTIVE" && <StatusPill tone="red">{l.status.toLowerCase()}</StatusPill>}
                <span className="ml-auto text-xs text-muted-foreground">joined {format(l.createdAt, "MMM d, yyyy")}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="rounded-xl border bg-card">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">Admin actions on this account</h2>
        {log.items.length === 0 ? <p className="p-4 text-sm text-muted-foreground">None.</p> : (
          <ul className="divide-y text-sm">{log.items.map((l) => <li key={l.id} className="px-4 py-2"><span className="font-mono text-xs">{l.action}</span> · {l.actor?.name ?? "system"} · <span className="text-xs text-muted-foreground">{format(l.createdAt, "MMM d, h:mm a")}</span>{(l.metadata as { reason?: string })?.reason ? <p className="text-xs text-muted-foreground">{(l.metadata as { reason?: string }).reason}</p> : null}</li>)}</ul>
        )}
      </section>
    </div>
  );
}
