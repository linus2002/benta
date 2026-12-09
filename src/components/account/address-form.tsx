"use client";

import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { NativeSelect } from "@/components/common/primitives";
import { Input } from "@/components/ui/input";
import { saveAddressAction } from "@/server/actions/buyer";

export const PH_REGIONS = [
  "NCR – Metro Manila", "CAR – Cordillera", "Region I – Ilocos", "Region II – Cagayan Valley", "Region III – Central Luzon",
  "Region IV-A – CALABARZON", "MIMAROPA", "Region V – Bicol", "Region VI – Western Visayas", "Region VII – Central Visayas",
  "Region VIII – Eastern Visayas", "Region IX – Zamboanga Peninsula", "Region X – Northern Mindanao", "Region XI – Davao",
  "Region XII – SOCCSKSARGEN", "Region XIII – Caraga", "BARMM",
];

export type AddressValues = {
  id?: string; label: string; recipient: string; phone: string; line1: string; line2: string | null;
  barangay: string; city: string; province: string; region: string; postalCode: string; isDefault: boolean;
};

export function AddressForm({ initial, onSaved }: { initial?: AddressValues; onSaved?: (id: string) => void }) {
  return (
    <ActionForm action={saveAddressAction} onSuccess={(d) => onSaved?.(d.id)} className="grid gap-3 sm:grid-cols-2">
      {(s) => {
        const e = fieldErrors(s);
        return (
          <>
            {initial?.id && <input type="hidden" name="id" value={initial.id} />}
            <Field label="Recipient name" name="recipient" errors={e} required>
              <Input id="recipient" name="recipient" defaultValue={initial?.recipient} autoComplete="name" required />
            </Field>
            <Field label="Mobile number" name="phone" errors={e} required>
              <Input id="phone" name="phone" defaultValue={initial?.phone} inputMode="tel" placeholder="09171234567" autoComplete="tel" required />
            </Field>
            <Field label="House no., street, building" name="line1" errors={e} className="sm:col-span-2" required>
              <Input id="line1" name="line1" defaultValue={initial?.line1} autoComplete="address-line1" required />
            </Field>
            <Field label="Unit / landmark (optional)" name="line2" errors={e} className="sm:col-span-2">
              <Input id="line2" name="line2" defaultValue={initial?.line2 ?? ""} autoComplete="address-line2" />
            </Field>
            <Field label="Barangay" name="barangay" errors={e} required>
              <Input id="barangay" name="barangay" defaultValue={initial?.barangay} required />
            </Field>
            <Field label="City / municipality" name="city" errors={e} required>
              <Input id="city" name="city" defaultValue={initial?.city} autoComplete="address-level2" required />
            </Field>
            <Field label="Province" name="province" errors={e} required>
              <Input id="province" name="province" defaultValue={initial?.province} autoComplete="address-level1" required />
            </Field>
            <Field label="Region" name="region" errors={e} required>
              <NativeSelect id="region" name="region" defaultValue={initial?.region ?? ""} required>
                <option value="" disabled>Select region</option>
                {PH_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Postal code" name="postalCode" errors={e} required>
              <Input id="postalCode" name="postalCode" defaultValue={initial?.postalCode} inputMode="numeric" maxLength={4} autoComplete="postal-code" required />
            </Field>
            <Field label="Label" name="label" errors={e}>
              <NativeSelect id="label" name="label" defaultValue={initial?.label ?? "Home"}>
                <option>Home</option><option>Work</option><option>Other</option>
              </NativeSelect>
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" name="isDefault" value="true" defaultChecked={initial?.isDefault} className="accent-primary" /> Set as default address
            </label>
            <div className="sm:col-span-2"><SubmitButton pendingText="Saving…">Save address</SubmitButton></div>
          </>
        );
      }}
    </ActionForm>
  );
}
