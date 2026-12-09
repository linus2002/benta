import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ExternalLink } from "lucide-react";
import { getAccessibleStores } from "@/server/auth/guards";
import { sellerPage, permsOf } from "@/server/seller/page";
import { db } from "@/server/db";
import { Logo } from "@/components/layout/site-header";
import { SellerNav, StoreSwitcher } from "@/components/seller/seller-nav";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: { template: "%s · Seller Center", default: "Seller Center" }, robots: { index: false } };

async function Chrome({ children }: { children: React.ReactNode }) {
  const ctx = await sellerPage();
  const [stores, toProcess, returns, unanswered] = await Promise.all([
    getAccessibleStores(ctx.user.id),
    db.order.count({ where: { storeId: ctx.store.id, status: "TO_PROCESS" } }),
    db.order.count({ where: { storeId: ctx.store.id, status: "RETURN_REQUESTED" } }),
    db.productQuestion.count({ where: { product: { storeId: ctx.store.id }, answer: null } }),
  ]);
  const status = ctx.store.status;
  return (
    <>
      <header className="sticky top-0 z-40 border-b bg-background print:hidden">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4">
          <Logo href="/seller" suffix="Seller" />
          <div className="ml-auto flex items-center gap-2">
            <StoreSwitcher stores={stores.map((s) => ({ id: s.id, name: s.name }))} current={ctx.store.id} />
            {status === "ACTIVE" && <Button variant="ghost" size="sm" render={<Link href={`/store/${ctx.store.slug}`} target="_blank" />}><ExternalLink /> <span className="hidden sm:inline">View store</span></Button>}
            <Button variant="outline" size="sm" render={<Link href="/" />}>Marketplace</Button>
            <Avatar className="size-8"><AvatarImage src={ctx.store.logoUrl ?? undefined} alt="" /><AvatarFallback>{ctx.store.name[0]}</AvatarFallback></Avatar>
          </div>
        </div>
        {status !== "ACTIVE" && (
          <div className={status === "PENDING" ? "bg-rating/15 text-amber-800" : "bg-sale/10 text-sale"}>
            <p className="mx-auto max-w-[1400px] px-4 py-2 text-sm">
              {status === "PENDING" && "Your store is under review. You can set up products now; they'll go live once we approve your store (usually within 1–2 business days)."}
              {status === "REJECTED" && "Your store application was not approved. Check your notifications for the reason, update your details in Settings, and contact support to re-apply."}
              {status === "SUSPENDED" && "Your store is suspended. Listings are hidden and changes are disabled. Contact support for details."}
              {status === "CLOSED" && "This store is closed."}
            </p>
          </div>
        )}
      </header>
      <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 lg:grid-cols-[210px_1fr] print:block print:p-0">
        <aside className="lg:sticky lg:top-20 lg:self-start print:hidden">
          <p className="mb-2 hidden truncate px-3 text-xs font-medium text-muted-foreground uppercase lg:block">{ctx.store.name}</p>
          <SellerNav perms={permsOf(ctx)} badges={{ "/seller/orders": toProcess + returns, "/seller/questions": unanswered }} />
        </aside>
        <main className="min-w-0">{children}</main>
      </div>
    </>
  );
}

export default function SellerLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-muted/30">
      <Suspense fallback={<div className="h-14 border-b bg-background" />}>
        <Chrome>{children}</Chrome>
      </Suspense>
    </div>
  );
}
