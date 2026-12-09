import type { Metadata } from "next";
import { Users } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { db } from "@/server/db";
import { PageHeader } from "@/components/common/primitives";
import { CopyButton } from "@/components/account/account-buttons";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Refer a friend" };

export default async function ReferralsPage() {
  const user = await requireUserPage("/account/referrals");
  const me = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { referralCode: true } });
  const referred = await db.user.findMany({
    where: { referredById: user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, createdAt: true, _count: { select: { orders: { where: { status: "COMPLETED" } } } } },
  });
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const link = me.referralCode ? `${base}/register?ref=${me.referralCode}` : null;
  return (
    <div className="space-y-6">
      <PageHeader title="Refer a friend" description="Your friend signs up with your link. When they complete their first order, you get a ₱100 voucher." />
      <div className="rounded-xl border bg-card p-5">
        {link ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Your referral code</p>
            <p className="font-mono text-2xl font-semibold tracking-wider">{me.referralCode}</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="max-w-full truncate rounded bg-muted px-2 py-1 text-xs">{link}</code>
              <CopyButton text={link} label="Copy link" />
            </div>
          </div>
        ) : <p className="text-sm text-muted-foreground">Referral codes are being set up for your account.</p>}
      </div>
      <section>
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><Users className="size-4" /> Friends who joined ({referred.length})</h2>
        {referred.length === 0 ? <p className="text-sm text-muted-foreground">No referrals yet — share your link!</p> : (
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {referred.map((r) => (
              <li key={r.id} className="flex justify-between p-3">
                <span>{r.name.split(" ")[0]} · joined {format(r.createdAt, "MMM d, yyyy")}</span>
                <span className={r._count.orders > 0 ? "text-success" : "text-muted-foreground"}>{r._count.orders > 0 ? "Reward earned" : "Waiting for first order"}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
