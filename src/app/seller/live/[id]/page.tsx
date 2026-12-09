import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { ExternalLink } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { getLivestream } from "@/server/live/service";
import { PageHeader, StatusPill } from "@/components/common/primitives";
import { LiveConsole, LiveControls } from "@/components/seller/live-forms";
import { CopyButton } from "@/components/account/account-buttons";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Live control room" };

export default async function LiveControlRoom({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const { id } = await params;
  const ctx = await sellerPage("live", `/seller/live/${id}`);
  const l = await getLivestream(id);
  if (!l || l.store.id !== ctx.store.id) notFound();
  return (
    <div className="space-y-4">
      <PageHeader
        title={l.title}
        description={`Scheduled ${format(l.scheduledAt, "EEE, MMM d · h:mm a")}`}
        back={{ href: "/seller/live", label: "Live" }}
        actions={<>
          <StatusPill tone={l.status === "LIVE" ? "red" : l.status === "SCHEDULED" ? "blue" : "gray"}>{l.status.toLowerCase()}</StatusPill>
          <Button variant="outline" size="sm" render={<Link href={`/live/${l.id}`} target="_blank" />}><ExternalLink /> Viewer page</Button>
        </>}
      />
      <LiveControls id={l.id} status={l.status} />
      {l.status === "SCHEDULED" && (
        <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
          <h2 className="font-semibold">Streaming setup</h2>
          <p className="text-muted-foreground">Stream from OBS (or your provider&apos;s app) to your streaming provider using the ingest URL they give you. {l.streamUrl ? "Viewers will watch the HLS playback URL below." : "No playback URL was set, so viewers will see the cover image, chat and products only."}</p>
          <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">Stream reference key</span><code className="rounded bg-muted px-2 py-1 text-xs">{l.streamKey}</code>{l.streamKey && <CopyButton text={l.streamKey} />}</div>
          {l.streamUrl && <p className="truncate text-xs">Playback: <code>{l.streamUrl}</code></p>}
        </section>
      )}
      <LiveConsole
        id={l.id}
        live={l.status === "LIVE"}
        initialPinned={l.pinnedProductId}
        initialViewers={l.viewerCount}
        initialComments={[...l.comments].reverse().map((c) => ({ id: c.id, body: c.body, user: c.user.name }))}
        products={l.products.map((p) => ({ id: p.product.id, name: p.product.name, basePrice: p.product.basePrice, image: p.product.images[0]?.url ?? null }))}
      />
    </div>
  );
}
