"use client";

import Link from "next/link";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { loginAction, registerAction } from "@/server/auth/actions";

export function PasswordInput({ name, autoComplete }: { name: string; autoComplete: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input id={name} name={name} type={show ? "text" : "password"} autoComplete={autoComplete} required className="pr-10" />
      <Button type="button" variant="ghost" size="icon-sm" className="absolute top-1/2 right-1 -translate-y-1/2" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}>
        {show ? <EyeOff /> : <Eye />}
      </Button>
    </div>
  );
}

export function LoginForm({ next, demo }: { next?: string; demo: boolean }) {
  return (
    <ActionForm action={loginAction} className="grid gap-4" refresh={false}>
      {(s) => {
        const e = fieldErrors(s);
        return (
          <>
            <input type="hidden" name="next" value={next ?? ""} />
            <Field label="Email" name="email" errors={e}>
              <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={demo ? "buyer1@palengke.test" : undefined} />
            </Field>
            <Field label="Password" name="password" errors={e}>
              <PasswordInput name="password" autoComplete="current-password" />
            </Field>
            <div className="-mt-2 text-right">
              <Link href="/forgot-password" className="text-sm text-primary hover:underline">Forgot password?</Link>
            </div>
            <SubmitButton className="w-full" pendingText="Signing in…">Log in</SubmitButton>
            <p className="text-center text-sm text-muted-foreground">
              New here?{" "}
              <Link className="font-medium text-primary hover:underline" href={`/register${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Create an account</Link>
            </p>
          </>
        );
      }}
    </ActionForm>
  );
}

export function RegisterForm({ next, referral }: { next?: string; referral?: string }) {
  return (
    <ActionForm action={registerAction} className="grid gap-4" refresh={false}>
      {(s) => {
        const e = fieldErrors(s);
        return (
          <>
            <input type="hidden" name="next" value={next ?? ""} />
            <Field label="Full name" name="name" errors={e} required>
              <Input id="name" name="name" autoComplete="name" required />
            </Field>
            <Field label="Email" name="email" errors={e} required>
              <Input id="email" name="email" type="email" autoComplete="email" required />
            </Field>
            <Field label="Password" name="password" errors={e} hint="At least 8 characters with a letter and a number" required>
              <PasswordInput name="password" autoComplete="new-password" />
            </Field>
            <Field label="Referral code (optional)" name="referralCode" errors={e}>
              <Input id="referralCode" name="referralCode" defaultValue={referral} />
            </Field>
            <SubmitButton className="w-full" pendingText="Creating account…">Create account</SubmitButton>
            <p className="text-center text-xs text-muted-foreground">
              By signing up you agree to our <Link href="/help#terms" className="underline">Terms</Link> and <Link href="/help#privacy" className="underline">Privacy Policy</Link>.
            </p>
            <p className="text-center text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link className="font-medium text-primary hover:underline" href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Log in</Link>
            </p>
          </>
        );
      }}
    </ActionForm>
  );
}
