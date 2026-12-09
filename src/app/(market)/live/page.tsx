import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { CalendarClock, Eye, Radio } from "lucide-react";
import { listLivestreams } from "@/server/live/service";
import { EmptyState, Img, PageHeader } from "@/components/common/primitives";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Live shopping" };

export default async function LivePage() {
  await io();
  const [live, upcoming] = await Promise.all([listLivestreams({ status: "LIVE", take: 24 }), listLivestreams({ status: "SCHEDULED", take: 24 })]);
  return (
    <div className="container-page space-y-8 py-6">
      <PageHeader title="Live shopping" description="Watch sellers demo products live, ask questions, and grab live-only vouchers." />
      <section>
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><Radio className="size-4 text-sale" /> Live now</h2>
        {live.length === 0 ? <EmptyState icon={Radio} title="No one is live right now" description="Check the schedule below." /> : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            {live.map((l) => (
              <Link key={l.id} href={`/live/${l.id}`} className="group overflow-hidden rounded-xl border bg-card">
                <div className="relative aspect-[3/4]">
                  <Img src={l.coverUrl} alt="" className="size-full transition group-hover:scale-105" />
                  <span className="absolute top-2 left-2 rounded bg-sale px-1.5 text-xs font-bold text-white">LIVE</span>
                  <span className="absolute top-2 right-2 flex items-center gap-1 rounded bg-black/60 px-1.5 text-xs text-white"><Eye className="size-3" />{l.viewerCount}</span>
                </div>
                <div className="p-3 text-sm">
                  <p className="line-clamp-2 font-medium">{l.title}</p>
                  <p className="text-xs text-muted-foreground">{l.store.name} · {l._count.products} products</p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
      <section>
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><CalendarClock className="size-4" /> Upcoming</h2>
        {upcoming.length === 0 ? <p className="text-sm text-muted-foreground">No scheduled streams.</p> : (
          <ul className="grid gap-3 md:grid-cols-2">
            {upcoming.map((l) => (
              <li key={l.id}>
                <Link href={`/live/${l.id}`} className="flex gap-3 rounded-xl border bg-card p-3 hover:border-primary">
                  <Img src={l.coverUrl} alt="" className="size-20 rounded-lg" />
                  <div className="text-sm">
                    <p className="font-medium">{l.title}</p>
                    <p className="text-muted-foreground">{l.store.name}</p>
                    <p className="text-xs text-primary">{format(l.scheduledAt, "EEE, MMM d · h:mm a")}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
