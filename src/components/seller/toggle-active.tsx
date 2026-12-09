"use client";

import { Switch } from "@/components/ui/switch";
import { ActionButton, useRun } from "@/components/common/client";
import { removeStaffAction, setPromotionActiveAction, setVoucherActiveAction } from "@/server/actions/seller";

export function ToggleActive({ kind, id, active, label }: { kind: "voucher" | "promotion"; id: string; active: boolean; label: string }) {
  const { run, pending } = useRun();
  return (
    <Switch checked={active} disabled={pending} aria-label={label}
      onCheckedChange={(c) => run(() => (kind === "voucher" ? setVoucherActiveAction(id, !!c) : setPromotionActiveAction(id, !!c)))} />
  );
}

export function RemoveStaffButton({ id, name }: { id: string; name: string }) {
  return <ActionButton size="sm" variant="outline" action={() => removeStaffAction(id)} confirm={{ title: `Remove ${name}?`, description: "They lose access to this store immediately.", destructive: true, confirmLabel: "Remove" }}>Remove</ActionButton>;
}
