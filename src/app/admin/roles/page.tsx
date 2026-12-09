import type { Metadata } from "next";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { listRoles } from "@/server/admin/people";
import { PageHeader, StatusPill } from "@/components/common/primitives";
import { AddAdminForm, RoleDialog } from "@/components/admin/forms";
import { DeleteRole, RemoveAdmin } from "@/components/admin/toggles";
import { ADMIN_PERMISSIONS } from "@/config/site";

export const metadata: Metadata = { title: "Admin roles" };

export default async function RolesPage() {
  await io();
  const me = await requireAdminPage("admins.manage");
  const roles = await listRoles();
  return (
    <div className="space-y-4">
      <PageHeader title="Admin roles" description="Least privilege: give each admin only the areas they work in." actions={<RoleDialog />} />
      <section className="rounded-xl border bg-card p-4"><h2 className="mb-3 text-sm font-semibold">Grant admin access</h2><AddAdminForm roles={roles.map((r) => ({ id: r.id, name: r.name }))} /></section>
      {roles.map((r) => (
        <section key={r.id} className="rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div><h2 className="font-semibold">{r.name} {r.permissions.includes("*") && <StatusPill tone="red">full access</StatusPill>}</h2>{r.description && <p className="text-sm text-muted-foreground">{r.description}</p>}</div>
            <div className="flex gap-1"><RoleDialog role={r} />{!r.permissions.includes("*") && r.members.length === 0 && <DeleteRole id={r.id} name={r.name} />}</div>
          </div>
          {!r.permissions.includes("*") && <p className="mt-2 flex flex-wrap gap-1">{r.permissions.map((p) => <span key={p} className="rounded bg-muted px-1.5 py-0.5 text-xs" title={ADMIN_PERMISSIONS[p as keyof typeof ADMIN_PERMISSIONS]}>{p}</span>)}</p>}
          <ul className="mt-3 divide-y rounded-lg border text-sm">
            {r.members.length === 0 && <li className="px-3 py-2 text-muted-foreground">No members.</li>}
            {r.members.map((m) => <li key={m.userId} className="flex items-center justify-between gap-2 px-3 py-2"><span>{m.user.name} <span className="text-xs text-muted-foreground">{m.user.email}</span></span>{m.userId !== me.id ? <RemoveAdmin userId={m.userId} name={m.user.name} /> : <span className="text-xs text-muted-foreground">you</span>}</li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
