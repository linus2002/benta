"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell, BellOff, GitCompare, Heart, Loader2, Minus, Plus, Share2, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useRun } from "@/components/common/client";
import { Price } from "@/components/common/primitives";
import { cn } from "@/lib/utils";
import { peso } from "@/lib/money";
import { addToCartAction } from "@/server/cart/actions";
import { buyNowAction, toggleWishlistAction, watchPriceAction, unwatchPriceAction } from "@/server/actions/buyer";

export type BuyVariant = { id: string; name: string; options: Record<string, string>; price: number; compareAtPrice: number | null; stock: number; imageUrl: string | null };

export const COMPARE_KEY = "plk_compare";

export function BuyBox({
  productId, productSlug, options, variants, isFlash, loggedIn, wishlisted, watch,
}: {
  productId: string;
  productSlug: string;
  options: { name: string; values: string[] }[];
  variants: BuyVariant[];
  /** Variants arrive pre-priced by the server (flash price in `price`, original in `compareAtPrice`). */
  isFlash: boolean;
  loggedIn: boolean;
  wishlisted: boolean;
  watch: { targetPrice: number | null } | null;
}) {
  const router = useRouter();
  const { run, pending } = useRun();
  const firstInStock = variants.find((v) => v.stock > 0) ?? variants[0];
  const [sel, setSel] = useState<Record<string, string>>(firstInStock?.options ?? {});
  const [qty, setQty] = useState(1);
  const [fav, setFav] = useState(wishlisted);
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState<"cart" | "buy" | null>(null);

  const variant = useMemo(
    () => (options.length ? variants.find((v) => options.every((o) => v.options[o.name] === sel[o.name])) : variants[0]) ?? null,
    [options, variants, sel],
  );
  const price = variant?.price ?? null;
  const was = variant?.compareAtPrice ?? null;
  const maxQty = Math.min(99, variant?.stock ?? 0);

  const isValueAvailable = (optName: string, value: string) =>
    variants.some((v) => v.stock > 0 && v.options[optName] === value && options.every((o) => o.name === optName || !sel[o.name] || v.options[o.name] === sel[o.name]));

  const needLogin = () => {
    if (loggedIn) return false;
    router.push(`/login?next=${encodeURIComponent(`/product/${productSlug}`)}`);
    return true;
  };

  const add = async (mode: "cart" | "buy") => {
    if (needLogin() || !variant) return;
    setBusy(mode);
    if (mode === "cart") await run(() => addToCartAction({ variantId: variant.id, quantity: qty }));
    else await run(() => buyNowAction({ variantId: variant.id, quantity: qty }), { refresh: false });
    setBusy(null);
  };

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ url, title: document.title });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      }
    } catch {}
  };

  const compare = () => {
    const ids: string[] = JSON.parse(localStorage.getItem(COMPARE_KEY) ?? "[]");
    const next = [productId, ...ids.filter((i) => i !== productId)].slice(0, 4);
    localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
    if (next.length < 2) toast.success("Added to compare. Add another product to compare side by side.");
    else router.push(`/compare?ids=${next.join(",")}`);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl bg-surface p-4">
        {price != null ? <Price value={price} compareAt={was} size="xl" /> : <span className="text-muted-foreground">Unavailable</span>}
        {isFlash && <p className="mt-1 text-xs font-medium text-sale">Flash sale price</p>}
      </div>

      {options.map((o) => (
        <div key={o.name}>
          <p className="mb-2 text-sm text-muted-foreground">
            {o.name}: <span className="font-medium text-foreground">{sel[o.name] ?? "Select"}</span>
          </p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={o.name}>
            {o.values.map((val) => {
              const avail = isValueAvailable(o.name, val);
              const active = sel[o.name] === val;
              return (
                <button
                  key={val}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => { setSel((s) => ({ ...s, [o.name]: val })); setQty(1); }}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 text-sm transition",
                    active ? "border-primary bg-primary/5 text-primary" : "hover:border-foreground/40",
                    !avail && "text-muted-foreground line-through decoration-muted-foreground/60",
                  )}
                >
                  {val}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className="flex items-center gap-4">
        <span className="text-sm text-muted-foreground">Quantity</span>
        <div className="flex items-center rounded-lg border">
          <Button type="button" variant="ghost" size="icon" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Decrease quantity"><Minus /></Button>
          <input
            className="w-12 bg-transparent text-center text-sm outline-none"
            inputMode="numeric"
            value={qty}
            onChange={(e) => setQty(Math.max(1, Math.min(maxQty || 1, Number(e.target.value.replace(/\D/g, "")) || 1)))}
            aria-label="Quantity"
          />
          <Button type="button" variant="ghost" size="icon" onClick={() => setQty((q) => Math.min(maxQty, q + 1))} disabled={qty >= maxQty} aria-label="Increase quantity"><Plus /></Button>
        </div>
        <span className="text-sm text-muted-foreground">
          {variant ? (variant.stock > 0 ? `${variant.stock} available` : "Out of stock") : "Choose options"}
        </span>
      </div>

      <div className="flex gap-3">
        <Button type="button" variant="outline" size="lg" className="flex-1 border-primary text-primary" onClick={() => add("cart")} disabled={!variant || variant.stock <= 0 || pending}>
          {busy === "cart" ? <Loader2 className="animate-spin" /> : <ShoppingCart />} Add to cart
        </Button>
        <Button type="button" size="lg" className="flex-1" onClick={() => add("buy")} disabled={!variant || variant.stock <= 0 || pending}>
          {busy === "buy" && <Loader2 className="animate-spin" />} Buy now
        </Button>
      </div>

      <div className="flex flex-wrap gap-1 border-t pt-4 text-sm">
        <Button
          type="button" variant="ghost" size="sm"
          onClick={() => !needLogin() && run(() => toggleWishlistAction(productId), { onSuccess: (on) => { setFav(on); toast.success(on ? "Saved to wishlist" : "Removed from wishlist"); } })}
        >
          <Heart className={cn(fav && "fill-sale text-sale")} /> {fav ? "Saved" : "Save"}
        </Button>

        {watch ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => run(() => unwatchPriceAction(productId))}>
            <BellOff /> Watching{watch.targetPrice ? ` (≤ ${peso(watch.targetPrice)})` : ""}
          </Button>
        ) : (
          <Popover>
            <PopoverTrigger render={<Button type="button" variant="ghost" size="sm" />} onClick={(e) => { if (needLogin()) e.preventDefault(); }}>
              <Bell /> Price alert
            </PopoverTrigger>
            <PopoverContent className="w-72">
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(() => watchPriceAction(productId, target ? Number(target) : null));
                }}
              >
                <p className="text-sm font-medium">Notify me when the price drops</p>
                <Input type="number" min={1} step="1" placeholder="Target price in ₱ (optional)" value={target} onChange={(e) => setTarget(e.target.value)} />
                <p className="text-xs text-muted-foreground">Leave blank to be alerted on any price drop.</p>
                <Button type="submit" size="sm" className="w-full" disabled={pending}>Watch price</Button>
              </form>
            </PopoverContent>
          </Popover>
        )}

        <Button type="button" variant="ghost" size="sm" onClick={compare}><GitCompare /> Compare</Button>
        <Button type="button" variant="ghost" size="sm" onClick={share}><Share2 /> Share</Button>
      </div>
    </div>
  );
}
