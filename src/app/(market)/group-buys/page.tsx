import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Users } from "lucide-react";
import { listGroupBuys } from "@/server/groupbuy/service";
import { EmptyState, Img, PageHeader, StatusPill } from "@/components/common/primitives";
import { Countdown } from "@/components/common/client";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Group buys" };

export default async function GroupBuysPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await io();
  const tab = (await searchParams).tab === "ended" ? "ENDED" : "OPEN";
  const items = await listGroupBuys(tab);
  return (
    <div className="container-page py-6">
      <PageHeader title="Group buys" description="Team up with other buyers to unlock a lower price. Nothing is charged unless the group reaches its goal." />
      <div className="mb-4 flex gap-2 text-sm">
        {(["OPEN", "ENDED"] as const).map((t) => (
          <Link key={t} href={t === "OPEN" ? "/group-buys" : "/group-buys?tab=ended"} className={cn("rounded-full border px-3 py-1", tab === t ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
            {t === "OPEN" ? "Open now" : "Recently ended"}
          </Link>
        ))}
      </div>
      {items.length === 0 ? (
        <EmptyState icon={Users} title={tab === "OPEN" ? "No open group buys" : "Nothing here yet"} description="Sellers start group buys on popular items — check back soon." />
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
          {items.map((g) => {
            const pct = Math.min(100, Math.round((g._count.participants / g.minParticipants) * 100));
            const off = Math.round((1 - g.groupPrice / g.product.basePrice) * 100);
            return (
              <Link key={g.id} href={`/group-buys/${g.id}`} className="group overflow-hidden rounded-xl border bg-card">
                <div className="relative aspect-square">
                  <Img src={g.product.images[0]?.url} alt="" className="size-full transition group-hover:scale-105" />
                  {off > 0 && <span className="absolute top-2 left-2 rounded bg-sale px-1.5 text-xs font-bold text-white">-{off}%</span>}
                </div>
                <div className="space-y-1.5 p-3 text-sm">
                  <p className="line-clamp-2 font-medium">{g.title}</p>
                  <p><span className="font-semibold text-sale">{peso(g.groupPrice)}</span> <span className="text-xs text-muted-foreground line-through">{peso(g.product.basePrice)}</span></p>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${pct}%` }} /></div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{g._count.participants}/{g.minParticipants} joined</span>
                    {tab === "OPEN" ? <Countdown to={g.deadline} /> : <StatusPill tone={g.status === "SUCCEEDED" ? "green" : "gray"}>{g.status === "SUCCEEDED" ? "Succeeded" : "Didn't reach goal"}</StatusPill>}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
