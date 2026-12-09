import type { Metadata } from "next";
import { io } from "next/cache";
import { sellerPage } from "@/server/seller/page";
import { listStaff } from "@/server/seller/store";
import { db } from "@/server/db";
import { PageHeader, StatusPill } from "@/components/common/primitives";
import { AddStaffForm, StoreProfileForm } from "@/components/seller/settings-forms";
import { RemoveStaffButton } from "@/components/seller/toggle-active";
import { STORE_PERMISSIONS, type StorePermission } from "@/config/site";

export const metadata: Metadata = { title: "Store settings" };

export default async function SettingsPage() {
  await io();
  const ctx = await sellerPage("settings", "/seller/settings");
  const [store, staff] = await Promise.all([db.store.findUniqueOrThrow({ where: { id: ctx.store.id } }), listStaff(ctx.store.id)]);
  return (
    <div className="space-y-6">
      <PageHeader title="Store settings" description={`palengke.ph/store/${store.slug}`} />
      <section className="rounded-xl border bg-card p-4 sm:p-6"><h2 className="mb-4 font-semibold">Store profile</h2><StoreProfileForm store={store} /></section>
      <section className="rounded-xl border bg-card p-4 sm:p-6">
        <h2 className="font-semibold">Staff</h2>
        <p className="mb-4 text-sm text-muted-foreground">Staff sign in with their own account and only see the sections you allow.</p>
        <ul className="mb-6 divide-y rounded-lg border text-sm">
          {staff.length === 0 && <li className="p-4 text-center text-muted-foreground">No staff yet.</li>}
          {staff.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-0 flex-1"><p className="font-medium">{s.user.name} <StatusPill tone={s.role === "MANAGER" ? "blue" : "gray"}>{s.role.toLowerCase()}</StatusPill></p><p className="text-xs text-muted-foreground">{s.user.email} · {s.permissions.map((p) => STORE_PERMISSIONS[p as StorePermission] ?? p).join(", ")}</p></div>
              {ctx.isOwner && <RemoveStaffButton id={s.id} name={s.user.name} />}
            </li>
          ))}
        </ul>
        {ctx.isOwner ? <><h3 className="mb-3 text-sm font-semibold">Add or update a staff member</h3><AddStaffForm /></> : <p className="text-sm text-muted-foreground">Only the store owner can add or remove staff.</p>}
      </section>
    </div>
  );
}
