"use client";

import Link from "next/link";
import { useState } from "react";
import { MailCheck, MessageSquareText, ShieldCheck, TriangleAlert } from "lucide-react";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoginForm, PasswordInput } from "@/components/auth/auth-forms";
import {
  phoneLoginAction,
  requestPasswordResetAction,
  resetPasswordAction,
  sendLoginCodeAction,
  sendPhoneCodeAction,
  verifyPhoneAction,
} from "@/server/auth/actions";

/** Shown only in development when no SMS/email provider is configured. */
function DevPreview({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-amber-400 bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      <p className="mb-1 flex items-center gap-1 font-medium"><TriangleAlert className="size-3.5" /> Development only: {label}</p>
      <div className="break-all">{children}</div>
    </div>
  );
}

const codeInput = (autoFocus = true) => (
  <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} placeholder="6-digit code" required autoFocus={autoFocus} className="text-center font-mono text-lg tracking-[0.4em]" />
);

// ── Login: email+password or SMS code ──────────────────────────────

export function LoginMethods({ next, demo }: { next?: string; demo: boolean }) {
  return (
    <Tabs defaultValue="email">
      <TabsList className="w-full">
        <TabsTrigger value="email">Email</TabsTrigger>
        <TabsTrigger value="sms">SMS code</TabsTrigger>
      </TabsList>
      <TabsContent value="email" className="pt-2"><LoginForm next={next} demo={demo} /></TabsContent>
      <TabsContent value="sms" className="pt-2"><PhoneLoginForm next={next} /></TabsContent>
    </Tabs>
  );
}

type Sent = { phone: string; masked: string; devCode?: string };

function PhoneLoginForm({ next }: { next?: string }) {
  const [sent, setSent] = useState<Sent | null>(null);

  if (!sent) {
    return (
      <ActionForm action={sendLoginCodeAction} className="grid gap-4" refresh={false} onSuccess={setSent}>
        {(s) => {
          const e = fieldErrors(s);
          return (
            <>
              <Field label="Mobile number" name="phone" errors={e} hint="Works for numbers you've verified in Account settings">
                <Input id="phone" name="phone" inputMode="tel" autoComplete="tel" placeholder="09171234567" required />
              </Field>
              <SubmitButton className="w-full" pendingText="Sending…">Send code</SubmitButton>
            </>
          );
        }}
      </ActionForm>
    );
  }

  return (
    <ActionForm action={phoneLoginAction} className="grid gap-4" refresh={false}>
      {(s) => {
        const e = fieldErrors(s);
        return (
          <>
            <input type="hidden" name="phone" value={sent.phone} />
            <input type="hidden" name="next" value={next ?? ""} />
            <p className="text-sm text-muted-foreground">Enter the code sent to <span className="font-medium text-foreground">{sent.masked}</span>.</p>
            {sent.devCode && <DevPreview label="no SMS provider is set, so here is the code">{sent.devCode}</DevPreview>}
            <Field label="Code" name="code" errors={e}>{codeInput()}</Field>
            <SubmitButton className="w-full" pendingText="Checking…">Log in</SubmitButton>
            <Button type="button" variant="ghost" size="sm" onClick={() => setSent(null)}>Use a different number</Button>
          </>
        );
      }}
    </ActionForm>
  );
}

// ── Forgot / reset password ────────────────────────────────────────

export function ForgotPasswordForm() {
  const [done, setDone] = useState<{ devLink?: string } | null>(null);

  if (done) {
    return (
      <div className="space-y-4 text-sm">
        <div className="flex gap-3 rounded-lg bg-muted p-3">
          <MailCheck className="mt-0.5 size-5 shrink-0 text-primary" />
          <p>If that email has an account, a reset link is on its way. It works for 30 minutes. Check your spam folder if you don&apos;t see it.</p>
        </div>
        {done.devLink && (
          <DevPreview label="no email provider is set, so here is the link">
            <Link href={done.devLink} className="font-medium underline">{done.devLink}</Link>
          </DevPreview>
        )}
        <Button variant="outline" className="w-full" onClick={() => setDone(null)}>Send again</Button>
      </div>
    );
  }

  return (
    <ActionForm action={requestPasswordResetAction} className="grid gap-4" refresh={false} successToast={false} onSuccess={setDone}>
      {(s) => {
        const e = fieldErrors(s);
        return (
          <>
            <Field label="Email" name="email" errors={e}>
              <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
            </Field>
            <SubmitButton className="w-full" pendingText="Sending…">Send reset link</SubmitButton>
            <p className="text-center text-sm text-muted-foreground">
              Verified your mobile number? <Link href="/login" className="font-medium text-primary hover:underline">Log in with an SMS code</Link> instead.
            </p>
          </>
        );
      }}
    </ActionForm>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  return (
    <ActionForm action={resetPasswordAction} className="grid gap-4" refresh={false}>
      {(s) => {
        const e = fieldErrors(s);
        return (
          <>
            <input type="hidden" name="token" value={token} />
            <Field label="New password" name="password" errors={e} hint="At least 8 characters with a letter and a number">
              <PasswordInput name="password" autoComplete="new-password" />
            </Field>
            <Field label="Confirm new password" name="confirm" errors={e}>
              <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
            </Field>
            <SubmitButton className="w-full" pendingText="Saving…">Set new password</SubmitButton>
            <p className="text-center text-xs text-muted-foreground">This signs you out on every other device.</p>
          </>
        );
      }}
    </ActionForm>
  );
}

// ── Account settings: verify mobile number ─────────────────────────

export function PhoneVerification({ phone, verified }: { phone: string | null; verified: boolean }) {
  const [sent, setSent] = useState<Sent | null>(null);

  if (verified && phone && !sent) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="flex items-center gap-2"><ShieldCheck className="size-5 text-emerald-600" /> <span className="font-medium">{phone}</span> is verified.</p>
        <p className="text-muted-foreground">To change it, edit your number in Profile above, then verify the new one.</p>
      </div>
    );
  }

  if (!sent) {
    return (
      <ActionForm action={sendPhoneCodeAction} className="grid max-w-sm gap-3" refresh={false} onSuccess={setSent}>
        {(s) => {
          const e = fieldErrors(s);
          return (
            <>
              <Field label="Mobile number" name="phone" errors={e}>
                <Input id="verify-phone" name="phone" inputMode="tel" defaultValue={phone ?? ""} placeholder="09171234567" required />
              </Field>
              <div><SubmitButton pendingText="Sending…"><MessageSquareText /> Send verification code</SubmitButton></div>
            </>
          );
        }}
      </ActionForm>
    );
  }

  return (
    <ActionForm action={verifyPhoneAction} className="grid max-w-sm gap-3" onSuccess={() => setSent(null)}>
      {(s) => {
        const e = fieldErrors(s);
        return (
          <>
            <input type="hidden" name="phone" value={sent.phone} />
            <p className="text-sm text-muted-foreground">We sent a code to <span className="font-medium text-foreground">{sent.masked}</span>. It expires in 10 minutes.</p>
            {sent.devCode && <DevPreview label="no SMS provider is set, so here is the code">{sent.devCode}</DevPreview>}
            <Field label="Code" name="code" errors={e}>{codeInput()}</Field>
            <div className="flex gap-2">
              <SubmitButton pendingText="Checking…">Verify</SubmitButton>
              <Button type="button" variant="ghost" onClick={() => setSent(null)}>Back</Button>
            </div>
          </>
        );
      }}
    </ActionForm>
  );
}
