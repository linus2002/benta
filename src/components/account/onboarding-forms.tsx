"use client";

import { useState } from "react";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { NativeSelect } from "@/components/common/primitives";
import { MediaUploader } from "@/components/common/uploader";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { applyRiderAction, applyStoreAction } from "@/server/actions/onboarding";

export function StoreApplicationForm() {
  const [type, setType] = useState("INDIVIDUAL");
  return (
    <ActionForm action={applyStoreAction} className="grid gap-4 sm:grid-cols-2" refresh={false}>
      {(s) => {
        const e = fieldErrors(s);
        return (
          <>
            <Field label="Store name" name="name" errors={e} className="sm:col-span-2" required hint="This is how buyers will see your shop">
              <Input id="name" name="name" maxLength={60} required />
            </Field>
            <Field label="About your store" name="description" errors={e} className="sm:col-span-2">
              <Textarea id="description" name="description" maxLength={1000} rows={3} />
            </Field>
            <Field label="Business type" name="businessType" errors={e} required>
              <NativeSelect id="businessType" name="businessType" value={type} onChange={(ev) => setType(ev.target.value)}>
                <option value="INDIVIDUAL">Individual seller</option>
                <option value="SOLE_PROPRIETOR">Sole proprietor (DTI)</option>
                <option value="CORPORATION">Corporation / partnership (SEC)</option>
              </NativeSelect>
            </Field>
            {type !== "INDIVIDUAL" ? (
              <Field label="Registered business name" name="businessName" errors={e}><Input id="businessName" name="businessName" maxLength={120} /></Field>
            ) : <div />}
            <Field label="TIN (optional)" name="taxId" errors={e}><Input id="taxId" name="taxId" maxLength={40} placeholder="000-000-000-000" /></Field>
            <div />
            <Field label="Pickup / warehouse address" name="businessAddress" errors={e} className="sm:col-span-2" required>
              <Input id="businessAddress" name="businessAddress" maxLength={300} required />
            </Field>
            <Field label="City / municipality" name="city" errors={e} required><Input id="city" name="city" required /></Field>
            <Field label="Province" name="province" errors={e} required><Input id="province" name="province" required /></Field>
            <Field label="Verification documents" name="documents" errors={e} className="sm:col-span-2" hint="Valid government ID; plus DTI/SEC and BIR certificates for registered businesses. Only our verification team can see these.">
              <MediaUploader name="documents" folder="docs" max={6} accept="document" label="Upload document" />
            </Field>
            <label className="flex items-start gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="agree" className="mt-1 accent-primary" required />
              <span>I agree to the seller policies, including the prohibited items list, commission rates, and counterfeit zero-tolerance policy.</span>
            </label>
            {e?.agree && <p className="text-xs text-destructive sm:col-span-2">{e.agree[0]}</p>}
            <div className="sm:col-span-2"><SubmitButton pendingText="Submitting…">Submit application</SubmitButton></div>
          </>
        );
      }}
    </ActionForm>
  );
}

export function RiderApplicationForm({ phone }: { phone: string | null }) {
  return (
    <ActionForm action={applyRiderAction} className="grid gap-4 sm:grid-cols-2">
      {(s) => {
        const e = fieldErrors(s);
        return (
          <>
            <Field label="Vehicle" name="vehicleType" errors={e} required>
              <NativeSelect id="vehicleType" name="vehicleType" defaultValue="MOTORCYCLE">
                <option value="MOTORCYCLE">Motorcycle</option><option value="BICYCLE">Bicycle</option><option value="CAR">Car</option><option value="VAN">Van</option>
              </NativeSelect>
            </Field>
            <Field label="Plate number" name="plateNumber" errors={e}><Input id="plateNumber" name="plateNumber" maxLength={20} /></Field>
            <Field label="Driver's license no." name="licenseNumber" errors={e} required><Input id="licenseNumber" name="licenseNumber" maxLength={30} required /></Field>
            <Field label="Mobile number" name="phone" errors={e} required><Input id="phone" name="phone" defaultValue={phone ?? ""} inputMode="tel" placeholder="09171234567" required /></Field>
            <Field label="Service area" name="serviceArea" errors={e} className="sm:col-span-2" required hint="City or area where you can deliver, e.g. Quezon City">
              <Input id="serviceArea" name="serviceArea" maxLength={80} required />
            </Field>
            <Field label="License & OR/CR photos" name="documents" errors={e} className="sm:col-span-2">
              <MediaUploader name="documents" folder="docs" max={6} accept="document" label="Upload document" />
            </Field>
            <div className="sm:col-span-2"><SubmitButton pendingText="Submitting…">Apply as rider</SubmitButton></div>
          </>
        );
      }}
    </ActionForm>
  );
}
