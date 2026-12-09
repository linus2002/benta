"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { NativeSelect } from "@/components/common/primitives";
import { MediaUploader } from "@/components/common/uploader";
import {
  adminRefundAction, resolveDisputeAction, saveBannerAction, saveCategoryAction, saveRoleAction, setAdminAction, setDefaultCommissionAction, updateCourierAction, updateSettingsAction,
} from "@/server/actions/admin";
import { ADMIN_PERMISSIONS } from "@/config/site";

const local = (d: Date | null | undefined) => (d ? new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "");
const iso = (s: string) => (s ? new Date(s).toISOString() : "");

function DialogForm({ trigger, title, children }: { trigger: React.ReactElement; title: string; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        {children(() => setOpen(false))}
      </DialogContent>
    </Dialog>
  );
}

// ── Categories ─────────────────────────────────────────────────────

type Cat = { id: string; name: string; slug: string; parentId: string | null; icon: string | null; sortOrder: number; isActive: boolean; requiresAuthenticity: boolean; commissionBps: number | null };

export function CategoryDialog({ cat, parents }: { cat?: Cat; parents: { id: string; name: string }[] }) {
  return (
    <DialogForm title={cat ? `Edit ${cat.name}` : "New category"} trigger={cat ? <Button size="icon" variant="ghost" aria-label={`Edit ${cat.name}`}><Pencil /></Button> : <Button><Plus /> New category</Button>}>
      {(close) => (
        <ActionForm action={saveCategoryAction} className="grid gap-3" onSuccess={close}>
          {(s) => (
            <>
              {cat && <input type="hidden" name="id" value={cat.id} />}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name" name="name" errors={fieldErrors(s)} required><Input id="name" name="name" defaultValue={cat?.name} maxLength={60} /></Field>
                <Field label="Slug" name="slug" errors={fieldErrors(s)} hint="Blank = from name"><Input id="slug" name="slug" defaultValue={cat?.slug} maxLength={60} /></Field>
              </div>
              <Field label="Parent" name="parentId" errors={fieldErrors(s)}>
                <NativeSelect id="parentId" name="parentId" defaultValue={cat?.parentId ?? ""}><option value="">— Top level —</option>{parents.filter((p) => p.id !== cat?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect>
              </Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Icon (lucide name)" name="icon" errors={fieldErrors(s)}><Input id="icon" name="icon" defaultValue={cat?.icon ?? ""} placeholder="smartphone" /></Field>
                <Field label="Sort order" name="sortOrder" errors={fieldErrors(s)}><Input id="sortOrder" name="sortOrder" type="number" min={0} defaultValue={cat?.sortOrder ?? 0} /></Field>
                <Field label="Commission %" name="commission" errors={fieldErrors(s)} hint="Blank = default"><Input id="commission" name="commission" inputMode="decimal" defaultValue={cat?.commissionBps != null ? String(cat.commissionBps / 100) : ""} /></Field>
              </div>
              <label className="flex items-center gap-3 text-sm"><Switch name="isActive" defaultChecked={cat?.isActive ?? true} /> Visible to buyers</label>
              <label className="flex items-center gap-3 text-sm"><Switch name="requiresAuthenticity" defaultChecked={cat?.requiresAuthenticity ?? false} /> Requires proof of authenticity (luxury, branded goods)</label>
              <SubmitButton>Save</SubmitButton>
            </>
          )}
        </ActionForm>
      )}
    </DialogForm>
  );
}

export function DefaultCommissionForm({ bps }: { bps: number }) {
  return (
    <ActionForm action={setDefaultCommissionAction} className="flex items-end gap-2">
      {(s) => (
        <>
          <Field label="Default commission %" name="rate" errors={fieldErrors(s)}><Input id="rate" name="rate" inputMode="decimal" defaultValue={String(bps / 100)} className="w-28" /></Field>
          <SubmitButton size="sm" variant="outline">Save</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

// ── Orders, refunds, disputes ──────────────────────────────────────

export function RefundForm({ orderId, max }: { orderId: string; max: number }) {
  return (
    <ActionForm action={adminRefundAction} className="grid gap-3" resetOnSuccess>
      {(s) => (
        <>
          <input type="hidden" name="orderId" value={orderId} />
          <Field label="Amount (₱)" name="amount" errors={fieldErrors(s)} hint={`Up to ₱${(max / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}`} required><Input id="amount" name="amount" inputMode="decimal" /></Field>
          <Field label="Reason" name="reason" errors={fieldErrors(s)} required><Input id="reason" name="reason" maxLength={300} placeholder="Item arrived damaged — partial refund" /></Field>
          <SubmitButton variant="outline" pendingText="Refunding…">Issue refund</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function DisputeForm({ disputeId, status, maxRefund }: { disputeId: string; status: string; maxRefund: number }) {
  const [outcome, setOutcome] = useState(status === "OPEN" ? "review" : "buyer");
  return (
    <ActionForm action={resolveDisputeAction} className="grid gap-3">
      {(s) => (
        <>
          <input type="hidden" name="disputeId" value={disputeId} />
          <Field label="Decision" name="outcome" errors={fieldErrors(s)}>
            <NativeSelect id="outcome" name="outcome" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
              {status === "OPEN" && <option value="review">Mark under review (notify buyer)</option>}
              <option value="buyer">Resolve for buyer</option>
              <option value="seller">Resolve for seller</option>
            </NativeSelect>
          </Field>
          {outcome !== "review" && <Field label="Decision note (sent to both parties)" name="resolution" errors={fieldErrors(s)} required><Textarea id="resolution" name="resolution" rows={3} maxLength={1000} /></Field>}
          {outcome === "buyer" && <Field label="Refund (₱)" name="refund" errors={fieldErrors(s)} hint={`Optional, up to ₱${(maxRefund / 100).toFixed(2)}. Leave blank if the return flow already refunds.`}><Input id="refund" name="refund" inputMode="decimal" /></Field>}
          {outcome === "seller" && <p className="text-xs text-muted-foreground">If a return is pending it will be closed and the order completed (seller gets paid).</p>}
          <SubmitButton>{outcome === "review" ? "Mark under review" : "Resolve dispute"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

// ── Promotions ─────────────────────────────────────────────────────

type BannerRow = { id: string; title: string; subtitle: string | null; imageUrl: string; link: string; placement: string; sortOrder: number; startsAt: Date | null; endsAt: Date | null; isActive: boolean };

export function BannerDialog({ banner }: { banner?: BannerRow }) {
  const [start, setStart] = useState(local(banner?.startsAt));
  const [end, setEnd] = useState(local(banner?.endsAt));
  return (
    <DialogForm title={banner ? "Edit banner" : "New banner"} trigger={banner ? <Button size="sm" variant="outline"><Pencil /> Edit</Button> : <Button><Plus /> New banner</Button>}>
      {(close) => (
        <ActionForm action={saveBannerAction} className="grid gap-3" onSuccess={close}>
          {(s) => (
            <>
              {banner && <input type="hidden" name="id" value={banner.id} />}
              <Field label="Image" name="image" errors={fieldErrors(s)} hint="Wide image, about 1600×500" required><MediaUploader name="image" folder="stores" max={1} initial={banner ? [banner.imageUrl] : []} label="Upload" /></Field>
              <Field label="Title" name="title" errors={fieldErrors(s)} required><Input id="title" name="title" defaultValue={banner?.title} maxLength={80} /></Field>
              <Field label="Subtitle" name="subtitle" errors={fieldErrors(s)}><Input id="subtitle" name="subtitle" defaultValue={banner?.subtitle ?? ""} maxLength={160} /></Field>
              <div className="grid gap-3 sm:grid-cols-[1fr_160px_90px]">
                <Field label="Link" name="link" errors={fieldErrors(s)} required><Input id="link" name="link" defaultValue={banner?.link ?? "/"} placeholder="/flash-deals" /></Field>
                <Field label="Placement" name="placement" errors={fieldErrors(s)}><NativeSelect id="placement" name="placement" defaultValue={banner?.placement ?? "HOME_HERO"}><option value="HOME_HERO">Home hero</option><option value="HOME_STRIP">Home strip</option><option value="CATEGORY_TOP">Category top</option></NativeSelect></Field>
                <Field label="Order" name="sortOrder" errors={fieldErrors(s)}><Input id="sortOrder" name="sortOrder" type="number" min={0} defaultValue={banner?.sortOrder ?? 0} /></Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Starts (optional)" name="startsAt" errors={fieldErrors(s)}><Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /><input type="hidden" name="startsAt" value={iso(start)} /></Field>
                <Field label="Ends (optional)" name="endsAt" errors={fieldErrors(s)}><Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /><input type="hidden" name="endsAt" value={iso(end)} /></Field>
              </div>
              <label className="flex items-center gap-3 text-sm"><Switch name="isActive" defaultChecked={banner?.isActive ?? true} /> Active</label>
              <SubmitButton>Save banner</SubmitButton>
            </>
          )}
        </ActionForm>
      )}
    </DialogForm>
  );
}

// ── Couriers ───────────────────────────────────────────────────────

type CourierRow = { code: string; name: string; isActive: boolean; baseFee: number; perKgFee: number; interIslandSurcharge: number; etaDaysMin: number; etaDaysMax: number; trackingUrl: string | null };

export function CourierDialog({ c }: { c: CourierRow }) {
  const p = (n: number) => String(n / 100);
  return (
    <DialogForm title={`Edit ${c.name}`} trigger={<Button size="sm" variant="outline"><Pencil /> Edit</Button>}>
      {(close) => (
        <ActionForm action={updateCourierAction} className="grid gap-3" onSuccess={close}>
          {(s) => (
            <>
              <input type="hidden" name="code" value={c.code} />
              <Field label="Display name" name="name" errors={fieldErrors(s)} required><Input id="name" name="name" defaultValue={c.name} /></Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Base fee ₱" name="baseFee" errors={fieldErrors(s)}><Input id="baseFee" name="baseFee" inputMode="decimal" defaultValue={p(c.baseFee)} /></Field>
                <Field label="Per kg ₱" name="perKgFee" errors={fieldErrors(s)}><Input id="perKgFee" name="perKgFee" inputMode="decimal" defaultValue={p(c.perKgFee)} /></Field>
                <Field label="Inter-island ₱" name="interIslandSurcharge" errors={fieldErrors(s)}><Input id="interIslandSurcharge" name="interIslandSurcharge" inputMode="decimal" defaultValue={p(c.interIslandSurcharge)} /></Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="ETA min (days)" name="etaDaysMin" errors={fieldErrors(s)}><Input id="etaDaysMin" name="etaDaysMin" type="number" min={0} defaultValue={c.etaDaysMin} /></Field>
                <Field label="ETA max (days)" name="etaDaysMax" errors={fieldErrors(s)}><Input id="etaDaysMax" name="etaDaysMax" type="number" min={0} defaultValue={c.etaDaysMax} /></Field>
              </div>
              <Field label="Tracking URL template" name="trackingUrl" errors={fieldErrors(s)} hint="Use {tracking} where the number goes."><Input id="trackingUrl" name="trackingUrl" defaultValue={c.trackingUrl ?? ""} placeholder="https://courier.ph/track?n={tracking}" /></Field>
              <label className="flex items-center gap-3 text-sm"><Switch name="isActive" defaultChecked={c.isActive} /> Offered at checkout</label>
              <SubmitButton>Save</SubmitButton>
            </>
          )}
        </ActionForm>
      )}
    </DialogForm>
  );
}

// ── Settings ───────────────────────────────────────────────────────

const METHODS: [string, string][] = [["COD", "Cash on delivery"], ["GCASH", "GCash"], ["MAYA", "Maya"], ["CARD", "Credit/debit card"], ["BANK_TRANSFER", "Online banking"]];

export function SettingsForm({ v }: { v: { "payments.enabledMethods": string[]; "orders.autoCompleteDays": number; "orders.returnWindowDays": number; "catalog.requireProductApproval": boolean; "sellers.requireApproval": boolean; "checkout.codRequiresVerifiedPhone": boolean; "payouts.minimumAmount": number; "marketing.abandonedCartHours": number; "platform.maintenanceMessage": string } }) {
  return (
    <ActionForm action={updateSettingsAction} className="grid gap-6">
      {(s) => (
        <>
          <fieldset className="grid gap-2"><legend className="mb-2 text-sm font-semibold">Payment methods at checkout</legend>
            {METHODS.map(([k, label]) => <label key={k} className="flex items-center gap-2 text-sm"><Checkbox name="enabledMethods[]" value={k} defaultChecked={v["payments.enabledMethods"].includes(k)} /> {label}</label>)}
            {fieldErrors(s)?.["payments.enabledMethods"] && <p className="text-xs text-destructive">{fieldErrors(s)!["payments.enabledMethods"][0]}</p>}
          </fieldset>
          <fieldset className="grid gap-3 sm:grid-cols-3"><legend className="mb-2 text-sm font-semibold">Orders & payouts</legend>
            <Field label="Auto-complete after delivery (days)" name="orders.autoCompleteDays" errors={fieldErrors(s)}><Input name="autoCompleteDays" type="number" min={1} max={60} defaultValue={v["orders.autoCompleteDays"]} /></Field>
            <Field label="Return window (days)" name="orders.returnWindowDays" errors={fieldErrors(s)}><Input name="returnWindowDays" type="number" min={1} max={60} defaultValue={v["orders.returnWindowDays"]} /></Field>
            <Field label="Minimum payout (₱)" name="minimumPayout" errors={fieldErrors(s)}><Input name="minimumPayout" inputMode="decimal" defaultValue={String(v["payouts.minimumAmount"] / 100)} /></Field>
            <Field label="Abandoned-cart reminder (hours)" name="abandonedCartHours" errors={fieldErrors(s)}><Input name="abandonedCartHours" type="number" min={1} max={720} defaultValue={v["marketing.abandonedCartHours"]} /></Field>
          </fieldset>
          <fieldset className="grid gap-3"><legend className="mb-2 text-sm font-semibold">Approvals</legend>
            <label className="flex items-center gap-3 text-sm"><Switch name="requireSellerApproval" defaultChecked={v["sellers.requireApproval"]} /> New stores need admin verification</label>
            <label className="flex items-center gap-3 text-sm"><Switch name="codRequiresVerifiedPhone" defaultChecked={v["checkout.codRequiresVerifiedPhone"]} /> Cash on Delivery needs an SMS-verified mobile number</label>
            <label className="flex items-center gap-3 text-sm"><Switch name="requireProductApproval" defaultChecked={v["catalog.requireProductApproval"]} /> New listings need admin review</label>
          </fieldset>
          <Field label="Site-wide notice" name="maintenanceMessage" errors={fieldErrors(s)} hint="Shown above the header on every marketplace page. Leave blank to hide."><Input name="maintenanceMessage" maxLength={300} defaultValue={v["platform.maintenanceMessage"]} placeholder="Scheduled maintenance Sunday 2–4 AM; checkout may be unavailable." /></Field>
          <SubmitButton className="justify-self-start" pendingText="Saving…">Save settings</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

// ── Roles ──────────────────────────────────────────────────────────

export function RoleDialog({ role }: { role?: { id: string; name: string; description: string | null; permissions: string[] } }) {
  const superRole = role?.permissions.includes("*");
  return (
    <DialogForm title={role ? `Edit ${role.name}` : "New role"} trigger={role ? <Button size="sm" variant="outline"><Pencil /> Edit</Button> : <Button><Plus /> New role</Button>}>
      {(close) => (
        <ActionForm action={saveRoleAction} className="grid gap-3" onSuccess={close}>
          {(s) => (
            <>
              {role && <input type="hidden" name="id" value={role.id} />}
              <Field label="Name" name="name" errors={fieldErrors(s)} required><Input id="name" name="name" defaultValue={role?.name} maxLength={40} /></Field>
              <Field label="Description" name="description" errors={fieldErrors(s)}><Input id="description" name="description" defaultValue={role?.description ?? ""} maxLength={200} /></Field>
              {superRole ? <><input type="hidden" name="permissions[]" value="*" /><p className="text-sm text-muted-foreground">Super-admin: full access (can&apos;t be narrowed).</p></> : (
                <Field label="Permissions" name="permissions" errors={fieldErrors(s)}>
                  <div className="grid gap-2">{Object.entries(ADMIN_PERMISSIONS).map(([k, label]) => <label key={k} className="flex items-start gap-2 text-sm"><Checkbox name="permissions[]" value={k} defaultChecked={role?.permissions.includes(k)} className="mt-0.5" /> <span>{label} <span className="font-mono text-xs text-muted-foreground">{k}</span></span></label>)}</div>
                </Field>
              )}
              <SubmitButton>Save role</SubmitButton>
            </>
          )}
        </ActionForm>
      )}
    </DialogForm>
  );
}

export function AddAdminForm({ roles }: { roles: { id: string; name: string }[] }) {
  return (
    <ActionForm action={setAdminAction} className="grid gap-3 sm:grid-cols-[1fr_200px_auto] sm:items-end" resetOnSuccess>
      {(s) => (
        <>
          <Field label="Email of existing account" name="email" errors={fieldErrors(s)}><Input id="email" name="email" type="email" /></Field>
          <Field label="Role" name="roleId" errors={fieldErrors(s)}><NativeSelect id="roleId" name="roleId">{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</NativeSelect></Field>
          <SubmitButton>Grant access</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
