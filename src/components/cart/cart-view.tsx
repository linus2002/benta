"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Minus, Plus, Store, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Img } from "@/components/common/primitives";
import { useRun, ActionButton } from "@/components/common/client";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";
import { removeCartItemsAction, selectAllAction, updateCartItemAction } from "@/server/cart/actions";
import type { CartStoreGroup } from "@/server/cart/service";

export function CartView({ groups, selectedSubtotal, selectedCount }: { groups: CartStoreGroup[]; selectedSubtotal: number; selectedCount: number }) {
  const router = useRouter();
  const { run, pending } = useRun();
  const all = groups.flatMap((g) => g.lines);
  const allSelected = all.length > 0 && all.every((l) => l.selected);
  const selectedIds = all.filter((l) => l.selected).map((l) => l.id);
  const unavailableIds = all.filter((l) => !l.available).map((l) => l.id);
  const blocking = all.some((l) => l.selected && l.issue);

  const setQty = (itemId: string, quantity: number) => run(() => updateCartItemAction({ itemId, quantity }));

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <div className="flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-sm">
          <label className="flex cursor-pointer items-center gap-3">
            <Checkbox checked={allSelected} disabled={pending} onCheckedChange={(c) => run(() => selectAllAction({ selected: !!c }))} aria-label="Select all items" />
            Select all ({all.length})
          </label>
          <div className="flex gap-2">
            {unavailableIds.length > 0 && (
              <ActionButton variant="ghost" size="sm" action={() => removeCartItemsAction(unavailableIds)} success="Removed unavailable items">
                Remove unavailable
              </ActionButton>
            )}
            {selectedIds.length > 0 && (
              <ActionButton
                variant="ghost" size="sm" className="text-sale"
                action={() => removeCartItemsAction(selectedIds)}
                success="Removed"
                confirm={{ title: `Remove ${selectedIds.length} item(s) from cart?`, destructive: true, confirmLabel: "Remove" }}
              >
                <Trash2 /> Delete selected
              </ActionButton>
            )}
          </div>
        </div>

        {groups.map((g) => {
          const groupAll = g.lines.every((l) => l.selected);
          return (
            <section key={g.store.id} className="rounded-xl border bg-card">
              <header className="flex items-center gap-3 border-b px-4 py-3">
                <Checkbox checked={groupAll} disabled={pending} onCheckedChange={(c) => run(() => selectAllAction({ selected: !!c, storeId: g.store.id }))} aria-label={`Select all from ${g.store.name}`} />
                <Link href={`/store/${g.store.slug}`} className="flex items-center gap-1.5 text-sm font-medium hover:text-primary"><Store className="size-4" />{g.store.name}</Link>
                {!g.store.isOpen && <span className="text-xs text-sale">On vacation</span>}
              </header>
              <ul className="divide-y">
                {g.lines.map((l) => (
                  <li key={l.id} className={cn("flex gap-3 p-4", !l.available && "opacity-60")}>
                    <Checkbox className="mt-8" checked={l.selected} disabled={pending} onCheckedChange={(c) => run(() => updateCartItemAction({ itemId: l.id, selected: !!c }))} aria-label={`Select ${l.productName}`} />
                    <Link href={`/product/${l.productSlug}`}><Img src={l.image} alt="" className="size-20 rounded-lg" /></Link>
                    <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <Link href={`/product/${l.productSlug}`} className="line-clamp-2 text-sm hover:text-primary">{l.productName}</Link>
                        {l.variantName !== "Default" && <p className="text-xs text-muted-foreground">Variation: {l.variantName}</p>}
                        {l.issue && <p className="text-xs font-medium text-sale">{l.issue}</p>}
                        <p className="mt-1 text-sm">
                          <span className={cn("font-semibold", l.unitPrice < l.originalPrice && "text-sale")}>{peso(l.unitPrice)}</span>
                          {l.unitPrice < l.originalPrice && <span className="ml-1.5 text-xs text-muted-foreground line-through">{peso(l.originalPrice)}</span>}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex items-center rounded-lg border">
                          <Button variant="ghost" size="icon-sm" disabled={pending || l.quantity <= 1} onClick={() => setQty(l.id, l.quantity - 1)} aria-label="Decrease"><Minus /></Button>
                          <span className="w-8 text-center text-sm tabular-nums">{l.quantity}</span>
                          <Button variant="ghost" size="icon-sm" disabled={pending || l.quantity >= Math.min(99, l.stock)} onClick={() => setQty(l.id, l.quantity + 1)} aria-label="Increase"><Plus /></Button>
                        </div>
                        <span className="w-24 text-right text-sm font-semibold">{peso(l.unitPrice * l.quantity)}</span>
                        <Button variant="ghost" size="icon-sm" disabled={pending} onClick={() => run(() => removeCartItemsAction([l.id]))} aria-label="Remove"><Trash2 /></Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <aside>
        <div className="sticky top-24 space-y-4 rounded-xl border bg-card p-5">
          <h2 className="font-semibold">Order summary</h2>
          <div className="flex justify-between text-sm"><span className="text-muted-foreground">Subtotal ({selectedCount} items)</span><span>{peso(selectedSubtotal)}</span></div>
          <p className="text-xs text-muted-foreground">Shipping, vouchers and loyalty discounts are applied at checkout.</p>
          {blocking && <p className="text-xs text-sale">Some selected items have issues. Unselect or fix them to continue.</p>}
          <Button className="w-full" size="lg" disabled={pending || selectedCount === 0 || blocking} onClick={() => router.push("/checkout")}>
            Check out
          </Button>
        </div>
      </aside>
    </div>
  );
}
