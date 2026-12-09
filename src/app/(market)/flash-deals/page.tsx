import type { Metadata } from "next";
import Link from "next/link";
import { Zap } from "lucide-react";
import { getFlashDeals } from "@/server/catalog/service";
import { ProductCard } from "@/components/product/product-card";
import { Countdown } from "@/components/common/client";
import { EmptyState } from "@/components/common/primitives";
import { buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { io } from "next/cache";

export const metadata: Metadata = { title: "Flash deals" };

export default async function FlashDealsPage() {
  await io(); // request-time render (prices, flash sales, stock change constantly)
  const flash = await getFlashDeals(60);
  return (
    <div className="container-page py-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-sale to-orange-500 p-5 text-white">
        <div className="flex items-center gap-3">
          <Zap className="size-8 fill-white" />
          <div>
            <h1 className="text-2xl font-semibold">{flash?.name ?? "Flash deals"}</h1>
            <p className="text-sm text-white/85">Limited stock at the lowest prices. Prices apply at checkout until the timer ends.</p>
          </div>
        </div>
        {flash && (
          <div className="rounded-lg bg-black/25 px-4 py-2 text-center">
            <p className="text-xs text-white/80">Ends in</p>
            <Countdown to={flash.endsAt} className="font-mono text-xl font-semibold tabular-nums" />
          </div>
        )}
      </div>
      {flash && flash.items.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {flash.items.map((p) => {
            const pct = p.stockLimit ? Math.min(100, Math.round((p.flashSold / p.stockLimit) * 100)) : null;
            return (
              <div key={p.id} className="flex flex-col gap-2">
                <ProductCard p={p} />
                {pct != null && (
                  <div className="px-1">
                    <Progress value={pct} className="h-1.5" />
                    <p className="mt-1 text-[11px] text-muted-foreground">{pct >= 100 ? "Sold out" : `${pct}% claimed`}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState title="No flash sale running right now" description="Check back soon — new flash deals drop every day." action={<Link href="/" className={buttonVariants({ variant: "outline" })}>Back to home</Link>} />
      )}
    </div>
  );
}
