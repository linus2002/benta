import { Suspense } from "react";
import { SiteHeader, Logo } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { MobileNav } from "@/components/layout/mobile-nav";
import { PlatformNotice } from "@/components/layout/platform-notice";

function HeaderFallback() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background">
      <div className="hidden h-8 border-b bg-muted/40 md:block" />
      <div className="container-page flex h-16 items-center gap-6">
        <Logo />
        <div className="hidden h-10 flex-1 animate-pulse rounded-full bg-muted md:block" />
      </div>
      <div className="hidden h-10 border-t md:block" />
    </header>
  );
}

export default function MarketLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense fallback={null}>
        <PlatformNotice />
      </Suspense>
      {/* Header is personalised (cart count, unread badges) → streamed at request time. */}
      <Suspense fallback={<HeaderFallback />}>
        <SiteHeader />
      </Suspense>
      <main className="min-h-[60vh]">{children}</main>
      <SiteFooter />
      <Suspense fallback={null}>
        <MobileNav />
      </Suspense>
    </>
  );
}
