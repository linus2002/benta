import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginMethods } from "@/components/auth/recovery-forms";
import { getCurrentUser } from "@/server/auth/session";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  if (await getCurrentUser()) redirect(next?.startsWith("/") && !next.startsWith("//") ? next : "/");
  const demo = process.env.NODE_ENV !== "production";
  return (
    <div className="w-full max-w-sm space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Welcome back</CardTitle>
          <CardDescription>Log in to shop, track orders and chat with sellers.</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginMethods next={next} demo={demo} />
        </CardContent>
      </Card>
      {demo && (
        <div className="rounded-lg border border-dashed bg-background p-3 text-xs text-muted-foreground">
          <p className="mb-1 font-medium text-foreground">Demo accounts (development only)</p>
          <p>Password for all: <code className="font-mono">Password123</code></p>
          <p>buyer1@ · seller1@ · rider1@ · admin@ — all <code className="font-mono">palengke.test</code></p>
        </div>
      )}
    </div>
  );
}
