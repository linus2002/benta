"use client";

import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { MediaUploader } from "@/components/common/uploader";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { updateProfileAction } from "@/server/actions/buyer";
import { changePasswordAction } from "@/server/auth/actions";

export function ProfileForm({ initial }: { initial: { name: string; phone: string | null; avatarUrl: string | null; bio: string | null; notifyEmail: boolean; notifySms: boolean; marketingOptIn: boolean } }) {
  return (
    <ActionForm action={updateProfileAction} className="grid gap-4">
      {(s) => {
        const e = fieldErrors(s);
        return (
          <>
            <Field label="Profile photo" name="avatar" errors={e}>
              <MediaUploader name="avatar" folder="avatars" max={1} initial={initial.avatarUrl ? [initial.avatarUrl] : []} label="Upload photo" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" name="name" errors={e} required><Input id="name" name="name" defaultValue={initial.name} required /></Field>
              <Field label="Mobile number" name="phone" errors={e} hint="Used for delivery updates via SMS"><Input id="phone" name="phone" defaultValue={initial.phone ?? ""} inputMode="tel" placeholder="09171234567" /></Field>
            </div>
            <Field label="Bio" name="bio" errors={e}><Textarea id="bio" name="bio" defaultValue={initial.bio ?? ""} maxLength={300} rows={2} /></Field>
            <fieldset className="space-y-2 text-sm">
              <legend className="mb-1 font-medium">Notifications</legend>
              <label className="flex items-center gap-2"><input type="checkbox" name="notifyEmail" value="true" defaultChecked={initial.notifyEmail} className="accent-primary" /> Order updates by email</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="notifySms" value="true" defaultChecked={initial.notifySms} className="accent-primary" /> Order updates by SMS</label>
              <label className="flex items-center gap-2"><input type="checkbox" name="marketingOptIn" value="true" defaultChecked={initial.marketingOptIn} className="accent-primary" /> Deals and promotions</label>
            </fieldset>
            <div><SubmitButton>Save profile</SubmitButton></div>
          </>
        );
      }}
    </ActionForm>
  );
}

export function PasswordForm() {
  return (
    <ActionForm action={changePasswordAction} resetOnSuccess className="grid max-w-sm gap-4">
      {(s) => {
        const e = fieldErrors(s);
        return (
          <>
            <Field label="Current password" name="current" errors={e}><Input id="current" name="current" type="password" autoComplete="current-password" required /></Field>
            <Field label="New password" name="next" errors={e} hint="At least 8 characters with a letter and a number"><Input id="next" name="next" type="password" autoComplete="new-password" required /></Field>
            <Field label="Confirm new password" name="confirm" errors={e}><Input id="confirm" name="confirm" type="password" autoComplete="new-password" required /></Field>
            <div><SubmitButton>Change password</SubmitButton></div>
          </>
        );
      }}
    </ActionForm>
  );
}
