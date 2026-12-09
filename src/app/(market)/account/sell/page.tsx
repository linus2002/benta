import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Store, TrendingUp, Wallet } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { db } from "@/server/db";
import { PageHeader } from "@/components/common/primitives";
import { StoreApplicationForm } from "@/components/account/onboarding-forms";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Start selling" };

export default async function SellPage() {
  const user = await requireUserPage("/account/sell");
  const store = await db.store.findFirst({ where: { ownerId: user.id }, orderBy: { createdAt: "desc" } });

  if (store && store.status !== "REJECTED" && store.status !== "CLOSED")
    return (
      <div className="rounded-xl border bg-card p-6 text-center">
        <Store className="mx-auto size-10 text-primary" />
        <h1 className="mt-3 text-xl font-semibold">{store.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {store.status === "PENDING" ? "Your application is under review (usually 1–2 business days). You can already add products." : store.status === "SUSPENDED" ? `Your store is suspended${store.suspendedReason ? `: ${store.suspendedReason}` : ""}.` : "Your store is live."}
        </p>
        <Link href="/seller" className={buttonVariants({ className: "mt-4" })}>Go to Seller Center</Link>
      </div>
    );

  return (
    <div className="space-y-6">
      <PageHeader title="Sell on Palengke" description="Reach buyers nationwide. No listing fees — a small commission only when you sell." />
      {store?.status === "REJECTED" && <p className="rounded-xl bg-sale/5 p-3 text-sm text-sale">Your previous application was not approved{store.suspendedReason ? `: ${store.suspendedReason}` : ""}. You can apply again below.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { icon: TrendingUp, t: "Grow with live & group buys", d: "Sell through livestreams, social posts and group deals." },
          { icon: Wallet, t: "Weekly payouts", d: "Earnings are released after delivery and paid to your bank or e-wallet." },
          { icon: BadgeCheck, t: "Trusted badge", d: "Verified stores and authenticity checks build buyer confidence." },
        ].map((b) => (
          <div key={b.t} className="rounded-xl border bg-card p-4 text-sm">
            <b.icon className="mb-2 size-5 text-primary" />
            <p className="font-medium">{b.t}</p>
            <p className="text-muted-foreground">{b.d}</p>
          </div>
        ))}
      </div>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-4 font-semibold">Store application</h2>
        <StoreApplicationForm />
      </section>
    </div>
  );
}
