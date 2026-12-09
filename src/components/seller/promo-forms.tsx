"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { NativeSelect } from "@/components/common/primitives";
import { createGroupBuyAction, createPromotionAction, createVoucherAction } from "@/server/actions/seller";
import type { ActionResult } from "@/server/errors";
import { peso } from "@/lib/money";

/** datetime-local value in the browser's zone. */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const isoFromLocal = (s: string) => (s ? new Date(s).toISOString() : "");

/** `action` lets admin reuse this form for platform-wide vouchers. */
export function NewVoucherDialog({ action = createVoucherAction, title = "New store voucher" }: { action?: (prev: unknown, fd: FormData) => Promise<ActionResult<void>>; title?: string }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("PERCENT");
  const [start, setStart] = useState(() => local(new Date()));
  const [end, setEnd] = useState(() => local(new Date(Date.now() + 7 * 86_400_000)));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}><Plus /> New voucher</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <ActionForm action={action} className="grid gap-3" onSuccess={() => setOpen(false)}>
          {(s) => (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Code" name="code" errors={fieldErrors(s)} required><Input id="code" name="code" maxLength={20} placeholder="SAVE50" className="uppercase" /></Field>
                <Field label="Type" name="discountType" errors={fieldErrors(s)}>
                  <NativeSelect id="discountType" name="discountType" value={type} onChange={(e) => setType(e.target.value)}>
                    <option value="PERCENT">% off</option><option value="FIXED">₱ off</option><option value="FREE_SHIPPING">Free shipping</option>
                  </NativeSelect>
                </Field>
              </div>
              <Field label="Title (shown to buyers)" name="title" errors={fieldErrors(s)} required><Input id="title" name="title" maxLength={80} placeholder="₱50 off orders over ₱500" /></Field>
              {type !== "FREE_SHIPPING" && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label={type === "PERCENT" ? "Percent off" : "Amount off (₱)"} name="value" errors={fieldErrors(s)} required><Input id="value" name="value" inputMode="decimal" /></Field>
                  {type === "PERCENT" && <Field label="Max discount (₱)" name="maxDiscount" errors={fieldErrors(s)} hint="Optional cap"><Input id="maxDiscount" name="maxDiscount" inputMode="decimal" /></Field>}
                </div>
              )}
              <div className="grid grid-cols-3 gap-3">
                <Field label="Min. spend (₱)" name="minSpend" errors={fieldErrors(s)}><Input id="minSpend" name="minSpend" inputMode="decimal" defaultValue="0" /></Field>
                <Field label="Total uses" name="usageLimit" errors={fieldErrors(s)} hint="Blank = unlimited"><Input id="usageLimit" name="usageLimit" inputMode="numeric" /></Field>
                <Field label="Per buyer" name="perUserLimit" errors={fieldErrors(s)}><Input id="perUserLimit" name="perUserLimit" inputMode="numeric" defaultValue="1" /></Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Starts" name="startsAt" errors={fieldErrors(s)}><Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /><input type="hidden" name="startsAt" value={isoFromLocal(start)} /></Field>
                <Field label="Ends" name="endsAt" errors={fieldErrors(s)}><Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} /><input type="hidden" name="endsAt" value={isoFromLocal(end)} /></Field>
              </div>
              <label className="flex items-center gap-2 text-sm"><Checkbox name="isPublic" defaultChecked /> Show on my store page (otherwise share the code yourself)</label>
              <SubmitButton pendingText="Creating…">Create voucher</SubmitButton>
            </>
          )}
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

type Prod = { id: string; name: string; basePrice: number };

export function NewPromotionDialog({ products }: { products: Prod[] }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [f, setF] = useState(() => ({ type: "FLASH_SALE", name: "", startsAt: local(new Date(Date.now() + 3600_000)), endsAt: local(new Date(Date.now() + 27 * 3600_000)), discountPercent: "20", buyQty: "1", getQty: "1", bundleQty: "2", bundlePrice: "" }));
  const [picked, setPicked] = useState<Record<string, string>>({}); // productId -> stockLimit
  const [q, setQ] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const num = (s: string) => (s.trim() ? Number(s) : null);
  const submit = () => start(async () => {
    const r = await createPromotionAction({
      type: f.type as "FLASH_SALE", name: f.name, startsAt: isoFromLocal(f.startsAt) as unknown as Date, endsAt: isoFromLocal(f.endsAt) as unknown as Date,
      discountPercent: f.type === "FLASH_SALE" ? num(f.discountPercent) : null,
      buyQty: f.type === "BOGO" ? num(f.buyQty) : null, getQty: f.type === "BOGO" ? num(f.getQty) : null,
      bundleQty: f.type === "BUNDLE" ? num(f.bundleQty) : null, bundlePrice: f.type === "BUNDLE" && f.bundlePrice ? Math.round(Number(f.bundlePrice) * 100) : null,
      items: Object.entries(picked).map(([productId, lim]) => ({ productId, stockLimit: f.type === "FLASH_SALE" && lim ? Number(lim) : null })),
    });
    if (!r.ok) { setErrors(r.fieldErrors ?? {}); toast.error(r.error); return; }
    toast.success("Promotion created");
    setOpen(false); setPicked({}); setErrors({});
  });
  const e = (k: string) => errors[k]?.[0];
  const shown = products.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 50);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}><Plus /> New promotion</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>New promotion</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5"><Label>Type</Label>
              <NativeSelect value={f.type} onChange={set("type")}><option value="FLASH_SALE">Flash sale (% off)</option><option value="BOGO">Buy X get Y free</option><option value="BUNDLE">Bundle deal (N for ₱)</option></NativeSelect>
            </div>
            <div className="grid gap-1.5"><Label>Name</Label><Input value={f.name} onChange={set("name")} maxLength={80} placeholder="Payday sale" />{e("name") && <p className="text-xs text-destructive">{e("name")}</p>}</div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5"><Label>Starts</Label><Input type="datetime-local" value={f.startsAt} onChange={set("startsAt")} /></div>
            <div className="grid gap-1.5"><Label>Ends</Label><Input type="datetime-local" value={f.endsAt} onChange={set("endsAt")} />{e("endsAt") && <p className="text-xs text-destructive">{e("endsAt")}</p>}</div>
          </div>
          {f.type === "FLASH_SALE" && <div className="grid gap-1.5"><Label>Discount %</Label><Input value={f.discountPercent} onChange={set("discountPercent")} inputMode="numeric" className="w-28" />{e("discountBps") && <p className="text-xs text-destructive">{e("discountBps")}</p>}</div>}
          {f.type === "BOGO" && <div className="flex items-end gap-2 text-sm"><div className="grid gap-1.5"><Label>Buy</Label><Input value={f.buyQty} onChange={set("buyQty")} className="w-20" inputMode="numeric" /></div><div className="grid gap-1.5"><Label>Get free</Label><Input value={f.getQty} onChange={set("getQty")} className="w-20" inputMode="numeric" /></div></div>}
          {f.type === "BUNDLE" && <div className="flex items-end gap-2 text-sm"><div className="grid gap-1.5"><Label>Any</Label><Input value={f.bundleQty} onChange={set("bundleQty")} className="w-20" inputMode="numeric" /></div><div className="grid gap-1.5"><Label>for ₱</Label><Input value={f.bundlePrice} onChange={set("bundlePrice")} className="w-28" inputMode="decimal" /></div>{e("bundleQty") && <p className="text-xs text-destructive">{e("bundleQty")}</p>}</div>}
          <div className="grid gap-1.5">
            <Label>Products ({Object.keys(picked).length} selected)</Label>
            <Input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Filter your live products" />
            {e("items") && <p className="text-xs text-destructive">{e("items")}</p>}
            <ul className="max-h-56 divide-y overflow-y-auto rounded-lg border text-sm">
              {shown.map((p) => (
                <li key={p.id} className="flex items-center gap-2 px-3 py-2">
                  <Checkbox checked={p.id in picked} onCheckedChange={(c) => setPicked((x) => { const n = { ...x }; if (c) n[p.id] = ""; else delete n[p.id]; return n; })} aria-label={p.name} />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="text-xs text-muted-foreground">{peso(p.basePrice)}</span>
                  {f.type === "FLASH_SALE" && p.id in picked && <Input value={picked[p.id]} onChange={(ev) => setPicked({ ...picked, [p.id]: ev.target.value })} placeholder="Limit" className="h-7 w-16 text-xs" inputMode="numeric" aria-label="Flash sale stock limit" />}
                </li>
              ))}
              {!shown.length && <li className="px-3 py-4 text-center text-muted-foreground">No live products.</li>}
            </ul>
          </div>
          <Button disabled={pending} onClick={submit}>Create promotion</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function NewGroupBuyDialog({ products }: { products: Prod[] }) {
  const [open, setOpen] = useState(false);
  const [deadline, setDeadline] = useState(() => local(new Date(Date.now() + 3 * 86_400_000)));
  const [pid, setPid] = useState("");
  const p = products.find((x) => x.id === pid);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}><Plus /> New group buy</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>Launch a group buy</DialogTitle></DialogHeader>
        <ActionForm action={createGroupBuyAction} className="grid gap-3" onSuccess={() => setOpen(false)}>
          {(s) => (
            <>
              <Field label="Product" name="productId" errors={fieldErrors(s)} required>
                <NativeSelect id="productId" name="productId" value={pid} onChange={(e) => setPid(e.target.value)}>
                  <option value="">Choose a live product…</option>
                  {products.map((x) => <option key={x.id} value={x.id}>{x.name} — {peso(x.basePrice)}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Title" name="title" errors={fieldErrors(s)} required><Input id="title" name="title" maxLength={100} placeholder="Team up for 30% off!" /></Field>
              <Field label="Group price (₱)" name="groupPrice" errors={fieldErrors(s)} hint={p ? `Regular price ${peso(p.basePrice)}. Other variants are discounted proportionally.` : undefined} required><Input id="groupPrice" name="groupPrice" inputMode="decimal" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Buyers needed" name="minParticipants" errors={fieldErrors(s)} required><Input id="minParticipants" name="minParticipants" inputMode="numeric" defaultValue="5" /></Field>
                <Field label="Max buyers" name="maxParticipants" errors={fieldErrors(s)} hint="Blank = no limit"><Input id="maxParticipants" name="maxParticipants" inputMode="numeric" /></Field>
              </div>
              <Field label="Deadline" name="deadline" errors={fieldErrors(s)}><Input type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} /><input type="hidden" name="deadline" value={isoFromLocal(deadline)} /></Field>
              <p className="text-xs text-muted-foreground">If enough buyers join by the deadline, each gets a cash-on-delivery order at the group price automatically. Make sure you have stock.</p>
              <SubmitButton pendingText="Launching…">Launch</SubmitButton>
            </>
          )}
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
