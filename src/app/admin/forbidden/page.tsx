import type { Metadata } from "next";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "No access" };

export default function Forbidden() {
  return (
    <div className="rounded-xl border bg-card px-6 py-16 text-center">
      <ShieldAlert className="mx-auto mb-4 size-10 text-muted-foreground" />
      <h1 className="text-xl font-semibold">You don&apos;t have permission for that page</h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Your admin role doesn&apos;t include this area. Ask a super-admin to update your role under Admin roles.</p>
      <Button className="mt-6" variant="outline" render={<Link href="/admin" />}>Back to overview</Button>
    </div>
  );
}
