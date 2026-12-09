"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Banknote, CreditCard, Landmark, Loader2, MapPin, Plus, Smartphone, Store, Ticket, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Img } from "@/components/common/primitives";
import { AddressForm } from "@/components/account/address-form";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";
import { placeOrderAction, quoteCheckoutAction } from "@/server/actions/buyer";

type Quote = Extract<Awaited<ReturnType<typeof quoteCheckoutAction>>, { ok: true }>["data"];
type Method = "COD" | "GCASH" | "MAYA" | "CARD" | "BANK_TRANSFER";
type ShipOpt = "STANDARD" | "EXPRESS" | "SAME_DAY";

export type CheckoutAddress = { id: string; label: string; recipient: string; phone: string; line1: string; line2: string | null; barangay: string; city: string; province: string; region: string; postalCode: string; isDefault: boolean };

const METHODS: { id: Method; label: string; hint: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "COD", label: "Cash on delivery", hint: "Pay the rider when your order arrives", icon: Banknote },
  { id: "GCASH", label: "GCash", hint: "Pay securely with your GCash wallet", icon: Smartphone },
  { id: "MAYA", label: "Maya", hint: "Pay with your Maya wallet", icon: Wallet },
  { id: "CARD", label: "Credit / debit card", hint: "Visa, Mastercard, JCB", icon: CreditCard },
  { id: "BANK_TRANSFER", label: "Online banking", hint: "BPI, BDO, UnionBank and more", icon: Landmark },
];

export function CheckoutView({ addresses, initialAddressId, sandbox }: { addresses: CheckoutAddress[]; initialAddressId: string | null; sandbox: boolean }) {
  const [addressId, setAddressId] = useState(initialAddressId);
  const [method, setMethod] = useState<Method>("COD");
  const [shipping, setShipping] = useState<Record<string, ShipOpt>>({});
  const [storeVouchers, setStoreVouchers] = useState<Record<string, string>>({});
  const [voucherDraft, setVoucherDraft] = useState<Record<string, string>>({});
  const [platformVoucher, setPlatformVoucher] = useState<string | null>(null);
  const [platformDraft, setPlatformDraft] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, startQuote] = useTransition();
  const [placing, startPlace] = useTransition();
  const [addrOpen, setAddrOpen] = useState(false);
  // One idempotency key per checkout attempt: retries/double-clicks can't create duplicate orders.
  const idemKey = useRef<string>("");

  const address = addresses.find((a) => a.id === addressId) ?? null;
  const input = useMemo(
    () => (addressId ? { addressId, paymentMethod: method, shipping, storeVouchers, platformVoucher, notes } : null),
    [addressId, method, shipping, storeVouchers, platformVoucher, notes],
  );

  const refreshQuote = useCallback(() => {
    if (!input) return;
    startQuote(async () => {
      const r = await quoteCheckoutAction(input);
      if (r.ok) {
        setQuote(r.data);
        setError(null);
        // COD may be unavailable for this cart/address: fall back to the first enabled method.
        if (input.paymentMethod === "COD" && !r.data.codAvailable) setMethod((r.data.enabledMethods.find((m) => m !== "COD") as Method) ?? "GCASH");
      } else {
        setError(r.error);
        setQuote(null);
      }
    });
    // notes don't affect price; exclude to avoid re-quoting on each keystroke
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressId, method, shipping, storeVouchers, platformVoucher]);

  useEffect(() => { refreshQuote(); }, [refreshQuote]);

  const place = () => {
    if (!input || !quote) return;
    idemKey.current ||= crypto.randomUUID();
    startPlace(async () => {
      const r = await placeOrderAction({ ...input, idempotencyKey: idemKey.current });
      // On success the action redirects; we only get here on error.
      if (r && !r.ok) {
        toast.error(r.error);
        refreshQuote();
      }
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-4">
        {/* Address */}
        <section className="rounded-xl border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-semibold"><MapPin className="size-4 text-primary" /> Delivery address</h2>
            <Dialog open={addrOpen} onOpenChange={setAddrOpen}>
              <DialogTrigger render={<Button variant="ghost" size="sm" />}><Plus /> New address</DialogTrigger>
              <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
                <DialogHeader><DialogTitle>New address</DialogTitle></DialogHeader>
                <AddressForm onSaved={(id) => { setAddrOpen(false); setAddressId(id); }} />
              </DialogContent>
            </Dialog>
          </div>
          {addresses.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add a delivery address to continue.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {addresses.map((a) => (
                <label key={a.id} className={cn("flex cursor-pointer gap-3 rounded-lg border p-3 text-sm", a.id === addressId && "border-primary bg-primary/5")}>
                  <input type="radio" name="address" className="mt-1 accent-primary" checked={a.id === addressId} onChange={() => setAddressId(a.id)} />
                  <span>
                    <span className="font-medium">{a.recipient}</span> <span className="text-muted-foreground">· {a.phone}</span>
                    {a.isDefault && <span className="ml-1 rounded bg-primary/10 px-1 text-[11px] text-primary">Default</span>}
                    <span className="block text-muted-foreground">{[a.line1, a.line2, a.barangay, a.city, a.province, a.postalCode].filter(Boolean).join(", ")}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </section>

        {error && <div className="rounded-xl border border-sale/40 bg-sale/5 p-4 text-sm text-sale">{error} {error.includes("Select") && <Link href="/cart" className="underline">Back to cart</Link>}</div>}

        {/* Store groups */}
        {quote?.groups.map((g) => (
          <section key={g.storeId} className="rounded-xl border bg-card">
            <header className="flex items-center gap-2 border-b px-4 py-3 text-sm font-medium"><Store className="size-4" /> {g.storeName}</header>
            <ul className="divide-y">
              {g.lines.map((l) => (
                <li key={l.id} className="flex gap-3 p-4 text-sm">
                  <Img src={l.image} alt="" className="size-14 rounded-lg" />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1">{l.productName}</p>
                    {l.variantName !== "Default" && <p className="text-xs text-muted-foreground">{l.variantName}</p>}
                    <p className="text-xs text-muted-foreground">{peso(l.unitPrice)} × {l.quantity}</p>
                  </div>
                  <span className="font-medium">{peso(l.unitPrice * l.quantity)}</span>
                </li>
              ))}
            </ul>
            <div className="space-y-3 border-t p-4 text-sm">
              <div>
                <p className="mb-1.5 font-medium">Shipping option</p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {g.shippingOptions.map((o) => (
                    <label key={o.option} className={cn("cursor-pointer rounded-lg border p-2.5", g.shipping.option === o.option && "border-primary bg-primary/5")}>
                      <input type="radio" className="sr-only" name={`ship-${g.storeId}`} checked={g.shipping.option === o.option} onChange={() => setShipping((s) => ({ ...s, [g.storeId]: o.option }))} />
                      <span className="block font-medium">{o.label}</span>
                      <span className="block text-xs text-muted-foreground">{peso(o.fee)} · {o.etaDaysMin === o.etaDaysMax ? `${o.etaDaysMin}` : `${o.etaDaysMin}–${o.etaDaysMax}`} day(s)</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Ticket className="hidden size-4 text-muted-foreground sm:block" />
                <Input
                  placeholder="Store voucher code"
                  className="sm:max-w-56"
                  value={voucherDraft[g.storeId] ?? storeVouchers[g.storeId] ?? ""}
                  onChange={(e) => setVoucherDraft((d) => ({ ...d, [g.storeId]: e.target.value.toUpperCase() }))}
                />
                <Button variant="outline" size="sm" onClick={() => setStoreVouchers((v) => ({ ...v, [g.storeId]: (voucherDraft[g.storeId] ?? "").trim() }))}>Apply</Button>
                {g.storeVoucher && <span className="text-xs text-success">−{peso(g.storeVoucher.discount)} ({g.storeVoucher.code})</span>}
                {g.storeVoucherError && <span className="text-xs text-sale">{g.storeVoucherError}</span>}
              </div>
              {g.promos.map((p) => <p key={p.promotionId} className="text-xs text-success">{p.name}: −{peso(p.discount)}</p>)}
              {g.loyalty && <p className="text-xs text-success">{g.loyalty.tier} member discount: −{peso(g.loyalty.discount)}</p>}
              <Textarea placeholder="Message for the seller (optional)" rows={1} maxLength={500} value={notes[g.storeId] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [g.storeId]: e.target.value }))} />
              <div className="flex justify-end gap-2 text-sm">Order total: <span className="font-semibold">{peso(g.total)}</span></div>
            </div>
          </section>
        ))}
        {!quote && !error && addressId && <div className="flex items-center justify-center rounded-xl border bg-card p-10 text-sm text-muted-foreground"><Loader2 className="mr-2 size-4 animate-spin" /> Calculating…</div>}

        {/* Payment */}
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 font-semibold">Payment method</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {METHODS.filter((m) => !quote || quote.enabledMethods.includes(m.id)).map((m) => {
              const disabled = m.id === "COD" && quote != null && !quote.codAvailable;
              return (
                <label key={m.id} className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm", method === m.id && "border-primary bg-primary/5", disabled && "cursor-not-allowed opacity-50")}>
                  <input type="radio" name="method" className="mt-1 accent-primary" checked={method === m.id} disabled={disabled} onChange={() => setMethod(m.id)} />
                  <m.icon className="mt-0.5 size-4 text-primary" />
                  <span>
                    <span className="block font-medium">{m.label}</span>
                    <span className="block text-xs text-muted-foreground">
                      {!disabled ? m.hint
                        : quote?.codBlockedReason === "PHONE" ? <>Verify your mobile number first. <Link href="/account/settings#phone" className="font-medium text-primary underline">Verify now</Link></>
                        : "Not available for orders above ₱20,000"}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          {sandbox && method !== "COD" && (
            <p className="mt-3 rounded-lg bg-rating/15 p-2.5 text-xs text-amber-800">
              Payments run in <b>sandbox mode</b> (no real money moves). You&apos;ll approve or decline the payment on a test gateway page.
            </p>
          )}
        </section>
      </div>

      {/* Summary */}
      <aside>
        <div className="sticky top-24 space-y-3 rounded-xl border bg-card p-5 text-sm">
          <h2 className="font-semibold">Summary</h2>
          <div className="flex gap-2">
            <Input placeholder="Platform voucher" value={platformDraft} onChange={(e) => setPlatformDraft(e.target.value.toUpperCase())} />
            <Button variant="outline" onClick={() => setPlatformVoucher(platformDraft.trim() || null)}>Apply</Button>
          </div>
          {quote?.platformVoucher && <p className="text-xs text-success">{quote.platformVoucher.code} applied</p>}
          {quote?.platformVoucherError && <p className="text-xs text-sale">{quote.platformVoucherError}</p>}
          {quote && (
            <dl className="space-y-1.5 border-t pt-3">
              <div className="flex justify-between"><dt className="text-muted-foreground">Merchandise subtotal</dt><dd>{peso(quote.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">Shipping</dt><dd>{peso(quote.shippingTotal)}</dd></div>
              {quote.discountTotal > 0 && <div className="flex justify-between text-success"><dt>Discounts</dt><dd>−{peso(quote.discountTotal)}</dd></div>}
              <div className="flex justify-between border-t pt-2 text-base font-semibold"><dt>Total</dt><dd className="text-primary">{peso(quote.grandTotal)}</dd></div>
            </dl>
          )}
          {address && <p className="text-xs text-muted-foreground">Delivering to {address.recipient}, {address.city}</p>}
          <Button size="lg" className="w-full" disabled={!quote || loading || placing} onClick={place}>
            {(placing || loading) && <Loader2 className="animate-spin" />} {placing ? "Placing order…" : "Place order"}
          </Button>
          <p className="text-center text-[11px] text-muted-foreground">By placing your order you agree to our Terms. Items are reserved for 30 minutes while awaiting online payment.</p>
        </div>
      </aside>
    </div>
  );
}
