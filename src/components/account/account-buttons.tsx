"use client";

import { toast } from "sonner";
import { Copy, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/common/client";
import { deleteAddressAction, unwatchPriceAction } from "@/server/actions/buyer";

export function UnwatchButton({ productId }: { productId: string }) {
  return <ActionButton variant="ghost" size="sm" action={() => unwatchPriceAction(productId)}><Trash2 /> Stop watching</ActionButton>;
}

export function DeleteAddressButton({ id }: { id: string }) {
  return (
    <ActionButton variant="ghost" size="sm" className="text-sale" action={() => deleteAddressAction(id)} confirm={{ title: "Delete this address?", destructive: true, confirmLabel: "Delete" }}>
      Delete
    </ActionButton>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  return (
    <Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(text).then(() => toast.success("Copied"))}>
      <Copy /> {label}
    </Button>
  );
}
