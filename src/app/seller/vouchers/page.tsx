import type { Metadata } from "next";
import { io } from "next/cache";
import { Tag } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { listStoreVouchers } from "@/server/seller/store";
import { EmptyState, PageHeader, StatusPill } from "@/components/common/primitives";
import { NewVoucherDialog } from "@/components/seller/promo-forms";
import { ToggleActive } from "@/components/seller/toggle-active";
import { peso } from "@/lib/money";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Vouchers" };

export default async function VouchersPage() {
  await io();
  const ctx = await sellerPage("promotions", "/seller/vouchers");
  const items = await listStoreVouchers(ctx.store.id);
  const now = new Date();
  return (
    <div>
      <PageHeader title="Vouchers" description="Store vouchers are funded by you and applied at checkout to orders from your store." actions={<NewVoucherDialog />} />
      {items.length === 0 ? <EmptyState icon={Tag} title="No vouchers yet" description="Create a voucher to reward followers or boost sales." action={<NewVoucherDialog />} /> : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground"><tr><th className="p-3">Voucher</th><th className="p-3">Discount</th><th className="p-3">Used</th><th className="p-3">Period</th><th className="p-3">Status</th><th className="p-3">Active</th></tr></thead>
            <tbody className="divide-y">
              {items.map((v) => {
                const state = !v.isActive ? ["Paused", "gray"] : v.endsAt < now ? ["Ended", "gray"] : v.startsAt > now ? ["Scheduled", "blue"] : v.usageLimit != null && v.usedCount >= v.usageLimit ? ["Fully used", "gray"] : ["Running", "green"];
                return (
                  <tr key={v.id}>
                    <td className="p-3"><p className="font-mono font-medium">{v.code}</p><p className="text-xs text-muted-foreground">{v.title}{v.isPublic ? "" : " · private"}</p></td>
                    <td className="p-3">{v.discountType === "PERCENT" ? `${v.value / 100}% off${v.maxDiscount ? ` (max ${peso(v.maxDiscount, { short: true })})` : ""}` : v.discountType === "FIXED" ? `${peso(v.value, { short: true })} off` : "Free shipping"}{v.minSpend ? <span className="block text-xs text-muted-foreground">min {peso(v.minSpend, { short: true })}</span> : null}</td>
                    <td className="p-3">{v.usedCount}{v.usageLimit != null ? ` / ${v.usageLimit}` : ""}</td>
                    <td className="p-3 text-xs">{format(v.startsAt, "MMM d, h:mm a")} –<br />{format(v.endsAt, "MMM d, h:mm a")}</td>
                    <td className="p-3"><StatusPill tone={state[1] as "green"}>{state[0]}</StatusPill></td>
                    <td className="p-3"><ToggleActive kind="voucher" id={v.id} active={v.isActive} label={`Voucher ${v.code} active`} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
