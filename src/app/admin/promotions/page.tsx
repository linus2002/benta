import type { Metadata } from "next";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { listBanners, listPlatformVouchers } from "@/server/admin/platform";
import { Img, PageHeader, StatusPill } from "@/components/common/primitives";
import { Table } from "@/components/admin/filters";
import { BannerDialog } from "@/components/admin/forms";
import { DeleteBanner, PlatformVoucherDialog, VoucherToggle } from "@/components/admin/toggles";
import { peso } from "@/lib/money";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Promotions" };

export default async function PromotionsAdmin() {
  await io();
  await requireAdminPage("promotions.manage");
  const [vouchers, banners] = await Promise.all([listPlatformVouchers(), listBanners()]);
  const now = new Date();
  return (
    <div className="space-y-8">
      <section>
        <PageHeader title="Platform vouchers" description="Funded by the platform; usable on any store. The platform share is tracked per order as platform discount." actions={<PlatformVoucherDialog />} />
        <Table head={["Code", "Discount", "Used", "Period", "Status", "Active"]} empty={vouchers.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No platform vouchers yet.</p>}>
          {vouchers.map((v) => {
            const state = !v.isActive ? ["paused", "gray"] : v.endsAt < now ? ["ended", "gray"] : v.startsAt > now ? ["scheduled", "blue"] : ["running", "green"];
            return (
              <tr key={v.id}>
                <td className="p-3"><p className="font-mono font-medium">{v.code}</p><p className="text-xs text-muted-foreground">{v.title}{v.isPublic ? "" : " · private"}</p></td>
                <td className="p-3 text-xs">{v.discountType === "PERCENT" ? `${v.value / 100}% off${v.maxDiscount ? ` (max ${peso(v.maxDiscount)})` : ""}` : v.discountType === "FIXED" ? `${peso(v.value)} off` : "Free shipping"}{v.minSpend ? ` · min ${peso(v.minSpend)}` : ""}</td>
                <td className="p-3 tabular-nums">{v.usedCount}{v.usageLimit ? ` / ${v.usageLimit}` : ""}</td>
                <td className="p-3 text-xs">{format(v.startsAt, "MMM d")} – {format(v.endsAt, "MMM d, yyyy")}</td>
                <td className="p-3"><StatusPill tone={state[1] as "green"}>{state[0]}</StatusPill></td>
                <td className="p-3"><VoucherToggle id={v.id} active={v.isActive} code={v.code} /></td>
              </tr>
            );
          })}
        </Table>
      </section>
      <section>
        <PageHeader title="Banners" description="Home hero carousel, home strip and category headers. Scheduled banners show only within their dates." actions={<BannerDialog />} />
        {banners.length === 0 ? <p className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">No banners.</p> : (
          <ul className="grid gap-3 md:grid-cols-2">
            {banners.map((b) => (
              <li key={b.id} className="overflow-hidden rounded-xl border bg-card">
                <Img src={b.imageUrl} alt="" className="aspect-[16/5] w-full" />
                <div className="flex items-start justify-between gap-2 p-3 text-sm">
                  <div className="min-w-0"><p className="font-medium">{b.title}</p><p className="truncate text-xs text-muted-foreground">{b.placement.toLowerCase().replace("_", " ")} · #{b.sortOrder} · {b.link}{b.startsAt || b.endsAt ? ` · ${b.startsAt ? format(b.startsAt, "MMM d") : "…"}–${b.endsAt ? format(b.endsAt, "MMM d") : "…"}` : ""}</p></div>
                  <div className="flex shrink-0 items-center gap-1">{!b.isActive && <StatusPill tone="gray">off</StatusPill>}<BannerDialog banner={b} /><DeleteBanner id={b.id} /></div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
