"use client";

import { Eye, EyeOff, Trash2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { ActionButton, useRun } from "@/components/common/client";
import { ReasonButton } from "@/components/admin/admin-ui";
import { createPlatformVoucherAction, deleteBannerAction, handleReportAction, removeAdminAction, deleteRoleAction, setContentStatusAction, setPlatformVoucherActiveAction } from "@/server/actions/admin";
import { NewVoucherDialog } from "@/components/seller/promo-forms";

export function PlatformVoucherDialog() {
  return <NewVoucherDialog action={createPlatformVoucherAction} title="New platform voucher" />;
}

export function VoucherToggle({ id, active, code }: { id: string; active: boolean; code: string }) {
  const { run, pending } = useRun();
  return <Switch checked={active} disabled={pending} aria-label={`Voucher ${code} active`} onCheckedChange={(c) => run(() => setPlatformVoucherActiveAction(id, !!c))} />;
}

export function DeleteBanner({ id }: { id: string }) {
  return <ActionButton size="icon" variant="ghost" action={() => deleteBannerAction(id)} confirm={{ title: "Delete this banner?", destructive: true, confirmLabel: "Delete" }}><Trash2 /><span className="sr-only">Delete banner</span></ActionButton>;
}

export function ContentToggle({ kind, id, visible }: { kind: "review" | "post"; id: string; visible: boolean }) {
  return visible
    ? <ActionButton size="sm" variant="outline" action={() => setContentStatusAction(kind, id, false)}><EyeOff /> Hide</ActionButton>
    : <ActionButton size="sm" variant="outline" action={() => setContentStatusAction(kind, id, true)}><Eye /> Show</ActionButton>;
}

export function ReportActions({ id, status, target }: { id: string; status: string; target: string }) {
  const canHide = ["REVIEW", "POST", "PRODUCT", "MESSAGE"].includes(target);
  const canSuspend = ["USER", "STORE", "MESSAGE", "POST", "REVIEW"].includes(target);
  const who = target === "STORE" ? "store" : target === "USER" ? "user" : "author";
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {status === "OPEN" && <ActionButton size="sm" variant="ghost" action={() => handleReportAction(id, "investigate", "")}>Investigate</ActionButton>}
      <ReasonButton size="sm" label="Dismiss" title="Dismiss report" description="No violation found. The reporter is notified." confirmLabel="Dismiss" action={(r) => handleReportAction(id, "dismiss", r)} presets={["No violation found", "Duplicate report", "Not enough evidence"]} />
      {canHide && <ReasonButton size="sm" variant="destructive" label={target === "PRODUCT" ? "Take down" : "Remove"} title={`Remove this ${target.toLowerCase()}?`} confirmLabel="Remove" action={(r) => handleReportAction(id, "hide", r)} presets={["Spam", "Harassment", "Counterfeit", "Misleading content"]} />}
      {canSuspend && <ReasonButton size="sm" variant="destructive" label={`Suspend ${who}`} title={`Suspend the ${who}?`} description="Their account (or store) is suspended and they're signed out." confirmLabel="Suspend" action={(r) => handleReportAction(id, "suspend", r)} presets={["Fraud", "Repeated harassment", "Scam attempts"]} />}
    </div>
  );
}

export function RemoveAdmin({ userId, name }: { userId: string; name: string }) {
  return <ActionButton size="sm" variant="ghost" action={() => removeAdminAction(userId)} confirm={{ title: `Remove admin access for ${name}?`, destructive: true, confirmLabel: "Remove" }}>Remove</ActionButton>;
}

export function DeleteRole({ id, name }: { id: string; name: string }) {
  return <ActionButton size="sm" variant="ghost" action={() => deleteRoleAction(id)} confirm={{ title: `Delete role "${name}"?`, destructive: true, confirmLabel: "Delete" }}>Delete</ActionButton>;
}
