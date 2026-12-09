import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { riderPage } from "@/server/rider/page";
import { riderCounts } from "@/server/rider/service";
import { Logo } from "@/components/layout/site-header";
import { OnlineToggle } from "@/components/rider/rider-ui";
import { RiderNav } from "@/components/rider/rider-nav";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: { template: "%s · Rider", default: "Rider" }, robots: { index: false } };

async function Chrome({ children }: { children: React.ReactNode }) {
  const { user, profile } = await riderPage();
  const counts = await riderCounts(user.id);
  return (
    <>
      <header className="sticky top-0 z-40 border-b bg-background">
        <div className="mx-auto flex h-14 max-w-xl items-center gap-3 px-4">
          <Logo href="/rider" suffix="Rider" />
          <div className="ml-auto flex items-center gap-3">
            <OnlineToggle online={profile.isOnline} />
            <Button variant="ghost" size="sm" render={<Link href="/" />}>Shop</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pt-4 pb-24">{children}</main>
      <RiderNav badge={counts.offers} />
    </>
  );
}

export default function RiderLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-muted/30">
      <Suspense fallback={<div className="mx-auto max-w-xl space-y-3 px-4 pt-20" aria-busy="true"><div className="h-24 animate-pulse rounded-xl bg-muted" /><div className="h-24 animate-pulse rounded-xl bg-muted" /></div>}>
        <Chrome>{children}</Chrome>
      </Suspense>
    </div>
  );
}
