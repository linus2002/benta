import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ShieldAlert } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { db } from "@/server/db";
import { Logo } from "@/components/layout/site-header";
import { AdminNav } from "@/components/admin/admin-nav";
import { Button } from "@/components/ui/button";
import { openRiskCount } from "@/server/fraud/service";
import { openErrorCount } from "@/server/monitoring/errors";

export const metadata: Metadata = { title: { template: "%s · Admin", default: "Admin" }, robots: { index: false } };

async function Chrome({ children }: { children: React.ReactNode }) {
  const user = await requireUserPage("/admin");
  if (!user.roles.includes("ADMIN")) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <ShieldAlert className="mx-auto mb-4 size-10 text-muted-foreground" />
        <h1 className="text-xl font-semibold">Admins only</h1>
        <p className="mt-2 text-sm text-muted-foreground">Your account doesn&apos;t have access to the admin center.</p>
        <Button className="mt-6" render={<Link href="/" />}>Back to marketplace</Button>
      </div>
    );
  }
  const [stores, riders, products, disputes, reports, payouts, refunds, risk, errors] = await Promise.all([
    db.store.count({ where: { status: "PENDING" } }),
    db.riderProfile.count({ where: { isApproved: false } }),
    db.product.count({ where: { status: "PENDING_REVIEW" } }),
    db.dispute.count({ where: { status: { in: ["OPEN", "UNDER_REVIEW"] } } }),
    db.report.count({ where: { status: { in: ["OPEN", "INVESTIGATING"] } } }),
    db.payout.count({ where: { status: { in: ["REQUESTED", "APPROVED"] } } }),
    db.refund.count({ where: { OR: [{ status: "FAILED" }, { status: "PENDING", payment: { method: "COD" } }] } }),
    openRiskCount(),
    openErrorCount(),
  ]);
  return (
    <>
      <header className="sticky top-0 z-40 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4">
          <Logo href="/admin" suffix="Admin" />
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-muted-foreground sm:inline">{user.name}</span>
            <Button variant="outline" size="sm" render={<Link href="/" />}>Marketplace</Button>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 lg:grid-cols-[210px_1fr]">
        <aside className="lg:sticky lg:top-20 lg:self-start"><AdminNav perms={user.adminPermissions} badges={{ "/admin/sellers": stores, "/admin/riders": riders, "/admin/products": products, "/admin/disputes": disputes, "/admin/reports": reports, "/admin/payouts": payouts, "/admin/refunds": refunds, "/admin/risk": risk, "/admin/errors": errors }} /></aside>
        <main className="min-w-0">{children}</main>
      </div>
    </>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-muted/30">
      <Suspense fallback={<div className="mx-auto max-w-[1400px] space-y-4 px-4 pt-20" aria-busy="true"><div className="h-8 w-56 animate-pulse rounded bg-muted" /><div className="h-72 animate-pulse rounded-xl bg-muted" /></div>}>
        <Chrome>{children}</Chrome>
      </Suspense>
    </div>
  );
}
