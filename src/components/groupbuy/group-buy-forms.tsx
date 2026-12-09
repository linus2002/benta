"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { ActionButton } from "@/components/common/client";
import { NativeSelect } from "@/components/common/primitives";
import { CopyButton } from "@/components/account/account-buttons";
import { Button } from "@/components/ui/button";
import { peso } from "@/lib/money";
import { joinGroupBuyAction, leaveGroupBuyAction } from "@/server/actions/buyer";

type Variant = { id: string; name: string; groupPrice: number; stock: number };
type Address = { id: string; label: string; summary: string; isDefault: boolean };

export function JoinGroupBuyForm({ groupBuyId, variants, addresses, refId }: { groupBuyId: string; variants: Variant[]; addresses: Address[]; refId?: string }) {
  const inStock = variants.filter((v) => v.stock > 0);
  const [variantId, setVariantId] = useState(inStock[0]?.id ?? "");
  const [qty, setQty] = useState(1);
  const v = variants.find((x) => x.id === variantId);
  if (!inStock.length) return <p className="text-sm text-muted-foreground">All variants are out of stock.</p>;
  if (!addresses.length)
    return (
      <div className="space-y-2 text-sm">
        <p>Add a delivery address before joining — orders ship automatically when the group succeeds.</p>
        <Button render={<Link href="/account/addresses" />} size="sm">Add address</Button>
      </div>
    );
  return (
    <ActionForm action={joinGroupBuyAction} className="space-y-3">
      {(s) => (
        <>
          <input type="hidden" name="groupBuyId" value={groupBuyId} />
          {refId && <input type="hidden" name="ref" value={refId} />}
          <div className="grid grid-cols-[1fr_96px] gap-3">
            <Field label="Variant" name="variantId" errors={fieldErrors(s)}>
              <NativeSelect id="variantId" name="variantId" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
                {variants.map((x) => (
                  <option key={x.id} value={x.id} disabled={x.stock <= 0}>
                    {x.name} — {peso(x.groupPrice)}{x.stock <= 0 ? " (sold out)" : ""}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Qty" name="quantity" errors={fieldErrors(s)}>
              <NativeSelect id="quantity" name="quantity" value={qty} onChange={(e) => setQty(Number(e.target.value))}>
                {[1, 2, 3, 4, 5].filter((n) => n <= (v?.stock ?? 5)).map((n) => <option key={n} value={n}>{n}</option>)}
              </NativeSelect>
            </Field>
          </div>
          <Field label="Deliver to" name="addressId" errors={fieldErrors(s)}>
            <NativeSelect id="addressId" name="addressId" defaultValue={addresses.find((a) => a.isDefault)?.id ?? addresses[0].id}>
              {addresses.map((a) => <option key={a.id} value={a.id}>{a.label} — {a.summary}</option>)}
            </NativeSelect>
          </Field>
          <p className="text-xs text-muted-foreground">
            Nothing is charged now. If the group reaches its goal by the deadline, a cash-on-delivery order for{" "}
            <b>{v ? peso(v.groupPrice * qty) : "—"}</b> + shipping is created for you. If not, the group closes and nothing happens.
          </p>
          <SubmitButton className="w-full" pendingText="Joining…">Join group buy</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function LeaveGroupBuyButton({ groupBuyId }: { groupBuyId: string }) {
  return (
    <ActionButton variant="outline" size="sm" action={() => leaveGroupBuyAction(groupBuyId)} confirm={{ title: "Leave this group buy?", description: "You can rejoin any time before the deadline.", confirmLabel: "Leave", destructive: true }}>
      Leave group
    </ActionButton>
  );
}

export function InviteLink({ url }: { url: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-2 text-xs">
      <span className="min-w-0 flex-1 truncate font-mono">{url}</span>
      <CopyButton text={url} />
    </div>
  );
}
