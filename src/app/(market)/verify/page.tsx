import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/common/primitives";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Verify authenticity" };

async function go(fd: FormData) {
  "use server";
  const code = String(fd.get("code") ?? "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 40);
  if (code) redirect(`/verify/${code}`);
}

export default function VerifyPage() {
  return (
    <div className="container-page max-w-xl py-10 text-center">
      <ShieldCheck className="mx-auto mb-3 size-12 text-primary" />
      <PageHeader title="Verify product authenticity" description="Enter the code printed on the authenticity tag or card included with your item." />
      <form action={go} className="flex gap-2">
        <Input name="code" placeholder="e.g. LMN-7F3K-92QD" aria-label="Authenticity code" required />
        <Button type="submit">Verify</Button>
      </form>
    </div>
  );
}
