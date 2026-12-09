import type { Metadata } from "next";
import { io } from "next/cache";
import { Zap } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { listStorePromotions } from "@/server/seller/store";
import { db } from "@/server/db";
import { EmptyState, PageHeader, StatusPill } from "@/components/common/primitives";
import { NewPromotionDialog } from "@/components/seller/promo-forms";
import { ToggleActive } from "@/components/seller/toggle-active";
import { peso } from "@/lib/money";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Promotions" };

export default async function PromotionsPage() {
  await io();
  const ctx = await sellerPage("promotions", "/seller/promotions");
  const [items, products] = await Promise.all([
    listStorePromotions(ctx.store.id),
    db.product.findMany({ where: { storeId: ctx.store.id, status: "ACTIVE" }, select: { id: true, name: true, basePrice: true }, orderBy: { name: "asc" } }),
  ]);
  const now = new Date();
  const dialog = <NewPromotionDialog products={products} />;
  return (
    <div>
      <PageHeader title="Promotions" description="Flash sales show a countdown on product pages; BOGO and bundle deals apply automatically in the cart." actions={dialog} />
      {items.length === 0 ? <EmptyState icon={Zap} title="No promotions yet" action={dialog} /> : (
        <ul className="space-y-3">
          {items.map((p) => {
            const state = !p.isActive ? ["Paused", "gray"] : p.endsAt < now ? ["Ended", "gray"] : p.startsAt > now ? ["Scheduled", "blue"] : ["Running", "green"];
            const deal = p.type === "FLASH_SALE" ? `${(p.discountBps ?? 0) / 100}% off` : p.type === "BOGO" ? `Buy ${p.buyQty} get ${p.getQty} free` : p.type === "BUNDLE" ? `Any ${p.bundleQty} for ${peso(p.bundlePrice ?? 0)}` : p.type.replace("_", " ").toLowerCase();
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.name} <span className="font-normal text-muted-foreground">· {deal}</span></p>
                  <p className="text-xs text-muted-foreground">{format(p.startsAt, "MMM d, h:mm a")} – {format(p.endsAt, "MMM d, h:mm a")}</p>
                  <p className="mt-1 line-clamp-1 text-xs">{p.items.map((i) => `${i.product.name}${i.stockLimit ? ` (${i.soldCount}/${i.stockLimit})` : ""}`).join(" · ")}</p>
                </div>
                <StatusPill tone={state[1] as "green"}>{state[0]}</StatusPill>
                <ToggleActive kind="promotion" id={p.id} active={p.isActive} label={`${p.name} active`} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
