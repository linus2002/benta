"use client";

import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { setStoreFlagsAction } from "@/server/actions/admin";

export function StoreFlagsForm({ storeId, isOfficial, commissionBps }: { storeId: string; isOfficial: boolean; commissionBps: number | null }) {
  return (
    <ActionForm action={setStoreFlagsAction} className="grid gap-3">
      {(s) => (
        <>
          <input type="hidden" name="storeId" value={storeId} />
          <label className="flex items-center gap-3 text-sm"><Switch name="isOfficial" defaultChecked={isOfficial} /> Official store badge</label>
          <Field label="Commission override (%)" name="commission" errors={fieldErrors(s)} hint="Blank = use category / default rate.">
            <Input id="commission" name="commission" inputMode="decimal" defaultValue={commissionBps != null ? String(commissionBps / 100) : ""} className="w-32" />
          </Field>
          <SubmitButton size="sm" className="justify-self-start">Save</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
