"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { NativeSelect } from "@/components/common/primitives";
import { MediaUploader } from "@/components/common/uploader";
import { addStaffAction, requestPayoutAction, updateStoreAction } from "@/server/actions/seller";
import { requestRiderPayoutAction } from "@/server/actions/rider";
import { STORE_PERMISSIONS } from "@/config/site";

export function PayoutForm({ max, min, kind = "store" }: { max: number; min: number; kind?: "store" | "rider" }) {
  const [method, setMethod] = useState("GCASH");
  return (
    <ActionForm action={kind === "rider" ? requestRiderPayoutAction : requestPayoutAction} className="grid gap-3" resetOnSuccess>
      {(s) => (
        <>
          <Field label="Amount (₱)" name="amount" errors={fieldErrors(s)} hint={`Min ₱${(min / 100).toLocaleString("en-PH")} · available ₱${(max / 100).toLocaleString("en-PH", { minimumFractionDigits: 2 })}`} required>
            <Input id="amount" name="amount" inputMode="decimal" placeholder="0.00" />
          </Field>
          <Field label="Send to" name="method" errors={fieldErrors(s)}>
            <NativeSelect id="method" name="method" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="GCASH">GCash</option><option value="MAYA">Maya</option><option value="BANK">Bank transfer</option>
            </NativeSelect>
          </Field>
          {method === "BANK" && <Field label="Bank" name="bankName" errors={fieldErrors(s)} required><Input id="bankName" name="bankName" placeholder="BDO, BPI, UnionBank…" /></Field>}
          <Field label="Account name" name="accountName" errors={fieldErrors(s)} required><Input id="accountName" name="accountName" autoComplete="name" /></Field>
          <Field label={method === "BANK" ? "Account number" : "Mobile number"} name="accountNumber" errors={fieldErrors(s)} required><Input id="accountNumber" name="accountNumber" inputMode="numeric" /></Field>
          <SubmitButton pendingText="Requesting…">Request payout</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

type StoreProfile = { name: string; description: string | null; logoUrl: string | null; coverUrl: string | null; announcement: string | null; policies: string | null; businessAddress: string | null; city: string | null; province: string | null; isOpen: boolean };

export function StoreProfileForm({ store }: { store: StoreProfile }) {
  return (
    <ActionForm action={updateStoreAction} className="grid gap-4">
      {(s) => (
        <>
          <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
            <Field label="Logo" name="logo" errors={fieldErrors(s)}><MediaUploader name="logo" folder="stores" max={1} initial={store.logoUrl ? [store.logoUrl] : []} label="Logo" /></Field>
            <Field label="Cover" name="cover" errors={fieldErrors(s)}><MediaUploader name="cover" folder="stores" max={1} initial={store.coverUrl ? [store.coverUrl] : []} label="Cover" /></Field>
          </div>
          <Field label="Store name" name="name" errors={fieldErrors(s)} required><Input id="name" name="name" defaultValue={store.name} maxLength={60} /></Field>
          <Field label="About" name="description" errors={fieldErrors(s)}><Textarea id="description" name="description" rows={3} maxLength={1000} defaultValue={store.description ?? ""} /></Field>
          <Field label="Announcement" name="announcement" errors={fieldErrors(s)} hint="Shown at the top of your store page."><Input id="announcement" name="announcement" maxLength={200} defaultValue={store.announcement ?? ""} /></Field>
          <Field label="Store policies" name="policies" errors={fieldErrors(s)} hint="Returns, warranty, shipping cut-off times…"><Textarea id="policies" name="policies" rows={4} maxLength={3000} defaultValue={store.policies ?? ""} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Pickup address" name="businessAddress" errors={fieldErrors(s)} className="sm:col-span-3"><Input id="businessAddress" name="businessAddress" defaultValue={store.businessAddress ?? ""} /></Field>
            <Field label="City" name="city" errors={fieldErrors(s)}><Input id="city" name="city" defaultValue={store.city ?? ""} /></Field>
            <Field label="Province" name="province" errors={fieldErrors(s)}><Input id="province" name="province" defaultValue={store.province ?? ""} /></Field>
          </div>
          <label className="flex items-center gap-3 rounded-lg border p-3 text-sm"><Switch name="isOpen" defaultChecked={store.isOpen} /> <span><span className="font-medium">Store open</span><span className="block text-xs text-muted-foreground">When closed, buyers can browse but not check out your products.</span></span></label>
          <SubmitButton className="justify-self-start" pendingText="Saving…">Save changes</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function AddStaffForm() {
  return (
    <ActionForm action={addStaffAction} className="grid gap-3" resetOnSuccess>
      {(s) => (
        <>
          <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
            <Field label="Email" name="email" errors={fieldErrors(s)} required><Input id="email" name="email" type="email" placeholder="teammate@example.com" /></Field>
            <Field label="Role" name="role" errors={fieldErrors(s)}><NativeSelect id="role" name="role" defaultValue="STAFF"><option value="STAFF">Staff</option><option value="MANAGER">Manager</option></NativeSelect></Field>
          </div>
          <Field label="Permissions" name="permissions" errors={fieldErrors(s)}>
            <div className="grid gap-2 sm:grid-cols-2">
              {Object.entries(STORE_PERMISSIONS).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 text-sm"><Checkbox name="permissions[]" value={k} defaultChecked={k === "orders" || k === "chat"} /> {label}</label>
              ))}
            </div>
          </Field>
          <SubmitButton className="justify-self-start" pendingText="Adding…">Add staff</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
