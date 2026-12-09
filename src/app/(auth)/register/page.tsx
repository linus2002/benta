import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RegisterForm } from "@/components/auth/auth-forms";
import { getCurrentUser } from "@/server/auth/session";
import { site } from "@/config/site";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string; ref?: string }> }) {
  const { next, ref } = await searchParams;
  if (await getCurrentUser()) redirect("/");
  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">Join {site.name}</CardTitle>
        <CardDescription>Shop from trusted local sellers across the Philippines.</CardDescription>
      </CardHeader>
      <CardContent>
        <RegisterForm next={next} referral={ref} />
      </CardContent>
    </Card>
  );
}
