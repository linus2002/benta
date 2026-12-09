import type { Metadata } from "next";
import { Tag } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { db } from "@/server/db";
import { EmptyState, PageHeader } from "@/components/common/primitives";
import { ClaimVoucherButton } from "@/components/product/product-interactions";
import { CopyButton } from "@/components/account/account-buttons";
import { peso } from "@/lib/money";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Vouchers" };

type V = { id: string; code: string; title: string; discountType: string; value: number; maxDiscount: number | null; minSpend: number; endsAt: Date; scope: string; store: { name: string } | null };

function VoucherCard({ v, action }: { v: V; action: React.ReactNode }) {
  const amount = v.discountType === "PERCENT" ? `${v.value / 100}% off` : v.discountType === "FREE_SHIPPING" ? "Free shipping" : `${peso(v.value, { short: true })} off`;
  return (
    <div className="flex items-center gap-4 rounded-xl border border-dashed bg-card p-4">
      <div className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-sale/10 text-sale"><Tag /></div>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">{amount}</p>
        <p className="truncate text-muted-foreground">{v.title} · {v.scope === "PLATFORM" ? "All stores" : v.store?.name}</p>
        <p className="text-xs text-muted-foreground">Min. spend {peso(v.minSpend, { short: true })}{v.maxDiscount ? ` · up to ${peso(v.maxDiscount, { short: true })}` : ""} · until {format(v.endsAt, "MMM d, yyyy")}</p>
        <p className="font-mono text-xs">{v.code}</p>
      </div>
      {action}
    </div>
  );
}

export default async function VouchersPage() {
  const user = await requireUserPage("/account/vouchers");
  const now = new Date();
  const live = { isActive: true, startsAt: { lte: now }, endsAt: { gt: now } };
  const [claimed, available] = await Promise.all([
    db.voucherClaim.findMany({ where: { userId: user.id, voucher: live }, include: { voucher: { include: { store: { select: { name: true } } } } }, orderBy: { claimedAt: "desc" } }),
    db.voucher.findMany({ where: { ...live, isPublic: true, scope: { in: ["PLATFORM", "STORE"] }, claims: { none: { userId: user.id } } }, include: { store: { select: { name: true } } }, orderBy: { endsAt: "asc" }, take: 30 }),
  ]);
  const usable = claimed.filter((c) => c.usedCount < c.voucher.perUserLimit);
  return (
    <div className="space-y-8">
      <PageHeader title="Vouchers" description="Enter the code at checkout. Store vouchers apply to that store's items only." />
      <section>
        <h2 className="mb-3 font-semibold">My wallet ({usable.length})</h2>
        {usable.length === 0 ? <EmptyState icon={Tag} title="No vouchers yet" description="Claim vouchers below or from store pages and live streams." /> : (
          <div className="grid gap-3 md:grid-cols-2">{usable.map((c) => <VoucherCard key={c.voucherId} v={c.voucher} action={<CopyButton text={c.voucher.code} label="Code" />} />)}</div>
        )}
      </section>
      {available.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">Available to claim</h2>
          <div className="grid gap-3 md:grid-cols-2">{available.map((v) => <VoucherCard key={v.id} v={v} action={<ClaimVoucherButton voucherId={v.id} claimed={false} loggedIn next="/account/vouchers" />} />)}</div>
        </section>
      )}
    </div>
  );
}
