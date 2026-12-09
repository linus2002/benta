"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Eye, Pin, PinOff, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionButton, useRealtime, useRun } from "@/components/common/client";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { Img } from "@/components/common/primitives";
import { MediaUploader } from "@/components/common/uploader";
import { createLiveVoucherAction, liveControlAction, pinLiveProductAction, scheduleLiveAction } from "@/server/actions/seller";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";

const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export function ScheduleLiveDialog({ products }: { products: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState(() => local(new Date(Date.now() + 3600_000)));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}><Plus /> Schedule live</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>Schedule a livestream</DialogTitle></DialogHeader>
        <ActionForm action={scheduleLiveAction} className="grid gap-3" onSuccess={() => setOpen(false)}>
          {(s) => (
            <>
              <Field label="Title" name="title" errors={fieldErrors(s)} required><Input id="title" name="title" maxLength={100} placeholder="Payday live: up to 50% off earbuds" /></Field>
              <Field label="Description" name="description" errors={fieldErrors(s)}><Textarea id="description" name="description" rows={2} maxLength={500} /></Field>
              <Field label="Cover image" name="cover" errors={fieldErrors(s)}><MediaUploader name="cover" folder="live" max={1} label="Add cover" /></Field>
              <Field label="Start time" name="scheduledAt" errors={fieldErrors(s)}><Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} /><input type="hidden" name="scheduledAt" value={when ? new Date(when).toISOString() : ""} /></Field>
              <Field label="HLS playback URL" name="streamUrl" errors={fieldErrors(s)} hint="From your streaming provider (Mux, Cloudflare Stream, AWS IVS…). Optional — without it, viewers see chat and products only.">
                <Input id="streamUrl" name="streamUrl" placeholder="https://…/index.m3u8" />
              </Field>
              <Field label="Featured products" name="productIds" errors={fieldErrors(s)}>
                <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border text-sm">
                  {products.map((p) => (
                    <li key={p.id}><label className="flex items-center gap-2 px-3 py-2"><Checkbox name="productIds[]" value={p.id} /> <span className="truncate">{p.name}</span></label></li>
                  ))}
                  {!products.length && <li className="px-3 py-4 text-center text-muted-foreground">You have no live products yet.</li>}
                </ul>
              </Field>
              <SubmitButton pendingText="Scheduling…">Schedule</SubmitButton>
            </>
          )}
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

export function LiveControls({ id, status }: { id: string; status: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {status === "SCHEDULED" && <ActionButton action={() => liveControlAction(id, "start")} confirm={{ title: "Go live now?", description: "Your followers will be notified." }}>Go live</ActionButton>}
      {status === "SCHEDULED" && <ActionButton variant="outline" action={() => liveControlAction(id, "cancel")} confirm={{ title: "Cancel this stream?", destructive: true, confirmLabel: "Cancel stream" }}>Cancel</ActionButton>}
      {status === "LIVE" && <ActionButton variant="destructive" action={() => liveControlAction(id, "end")} confirm={{ title: "End the stream?", description: "Live vouchers stop working when the stream ends.", destructive: true, confirmLabel: "End stream" }}>End stream</ActionButton>}
    </div>
  );
}

type Comment = { id: string; body: string; user: string };

/** Seller's control room: realtime viewers & comments, pin products, drop vouchers. */
export function LiveConsole({ id, live, products, initialPinned, initialComments, initialViewers }: { id: string; live: boolean; products: { id: string; name: string; basePrice: number; image: string | null }[]; initialPinned: string | null; initialComments: Comment[]; initialViewers: number }) {
  const [pinned, setPinned] = useState(initialPinned);
  const [comments, setComments] = useState(initialComments);
  const [viewers, setViewers] = useState(initialViewers);
  const [voucher, setVoucher] = useState({ code: "", title: "", value: "", minSpend: "0", usageLimit: "50" });
  const { run, pending } = useRun();

  useRealtime(`live=${id}`, (e) => {
    if (e.channel !== `live:${id}`) return;
    if (e.type === "comment") setComments((c) => [...c.slice(-199), e.comment as Comment]);
    if (e.type === "viewers") setViewers(Number(e.count) || 0);
    if (e.type === "pin") setPinned((e.productId as string | null) ?? null);
  }, live);

  const pin = (pid: string | null) => run(() => pinLiveProductAction(id, pid), { refresh: false, onSuccess: () => setPinned(pid) });
  const drop = () => run(() => createLiveVoucherAction(id, { code: voucher.code, title: voucher.title, value: Number(voucher.value), minSpend: Number(voucher.minSpend) || 0, usageLimit: Number(voucher.usageLimit) || 1 }), {
    onSuccess: () => { setVoucher({ code: "", title: "", value: "", minSpend: "0", usageLimit: "50" }); toast.success("Voucher sent to viewers"); },
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <section className="rounded-xl border bg-card">
          <h2 className="flex items-center justify-between border-b px-4 py-2.5 text-sm font-semibold">Products <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground"><Eye className="size-3" /> {viewers} watching</span></h2>
          <ul className="divide-y">
            {products.map((p) => (
              <li key={p.id} className={cn("flex items-center gap-3 p-3 text-sm", pinned === p.id && "bg-primary/5")}>
                <Img src={p.image} alt="" className="size-12 rounded-lg" />
                <div className="min-w-0 flex-1"><p className="line-clamp-1">{p.name}</p><p className="text-xs text-muted-foreground">{peso(p.basePrice)}</p></div>
                {pinned === p.id
                  ? <Button size="sm" variant="secondary" disabled={pending || !live} onClick={() => pin(null)}><PinOff /> Unpin</Button>
                  : <Button size="sm" variant="outline" disabled={pending || !live} onClick={() => pin(p.id)}><Pin /> Pin</Button>}
              </li>
            ))}
          </ul>
        </section>
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <h2 className="text-sm font-semibold">Drop a live voucher</h2>
          <p className="text-xs text-muted-foreground">Fixed ₱ off, claimable only by viewers while you&apos;re live (one per buyer).</p>
          <div className="grid gap-2 sm:grid-cols-5">
            <Input value={voucher.code} onChange={(e) => setVoucher({ ...voucher, code: e.target.value.toUpperCase() })} placeholder="Code" aria-label="Code" />
            <Input value={voucher.title} onChange={(e) => setVoucher({ ...voucher, title: e.target.value })} placeholder="Title" aria-label="Title" className="sm:col-span-2" />
            <Input value={voucher.value} onChange={(e) => setVoucher({ ...voucher, value: e.target.value })} placeholder="₱ off" inputMode="decimal" aria-label="Amount off" />
            <Input value={voucher.usageLimit} onChange={(e) => setVoucher({ ...voucher, usageLimit: e.target.value })} placeholder="Qty" inputMode="numeric" aria-label="Quantity" />
          </div>
          <div className="flex items-center gap-2">
            <Input value={voucher.minSpend} onChange={(e) => setVoucher({ ...voucher, minSpend: e.target.value })} className="w-36" inputMode="decimal" aria-label="Minimum spend" placeholder="Min spend ₱" />
            <Button disabled={!live || pending || !voucher.code || !voucher.title || !voucher.value} onClick={drop}>Drop voucher</Button>
          </div>
        </section>
      </div>
      <aside className="flex h-[60dvh] flex-col rounded-xl border bg-card">
        <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Live chat</h2>
        <div className="flex-1 space-y-2 overflow-y-auto p-3 text-sm">
          {comments.length === 0 && <p className="text-center text-xs text-muted-foreground">{live ? "Comments will appear here." : "Chat opens when you go live."}</p>}
          {comments.map((c) => <p key={c.id}><span className="font-medium text-primary">{c.user}</span> {c.body}</p>)}
        </div>
      </aside>
    </div>
  );
}
