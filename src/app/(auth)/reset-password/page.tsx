import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { ResetPasswordForm } from "@/components/auth/recovery-forms";
import { peekResetToken } from "@/server/auth/codes";
import { io } from "next/cache";

// The token is in the URL: keep it out of Referer headers and search engines.
export const metadata: Metadata = { title: "Set a new password", robots: { index: false }, referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  await io(); // checks token expiry against the current time
  const { token = "" } = await searchParams;
  const rec = await peekResetToken(token);
  return (
    <div className="w-full max-w-sm">
      <Card>
        {rec ? (
          <>
            <CardHeader>
              <CardTitle className="text-xl">Set a new password</CardTitle>
              <CardDescription>For {rec.target}</CardDescription>
            </CardHeader>
            <CardContent><ResetPasswordForm token={token} /></CardContent>
          </>
        ) : (
          <>
            <CardHeader>
              <CardTitle className="text-xl">This link has expired</CardTitle>
              <CardDescription>Reset links work once, for 30 minutes. Request a new one to continue.</CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/forgot-password" className={buttonVariants({ className: "w-full" })}>Request a new link</Link>
            </CardContent>
          </>
        )}
      </Card>
    </div>
  );
}
