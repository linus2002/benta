"use client";

import { ReasonButton } from "@/components/admin/admin-ui";
import { ActionButton } from "@/components/common/client";
import { clearRiskAction, confirmFraudAction, setErrorStatusAction } from "@/server/actions/admin";

export function RiskActions({ orderId, cancellable }: { orderId: string; cancellable: boolean }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      <ReasonButton size="sm" label="Looks safe" title="Mark this order as safe?" description="Clears the flag. The seller ships as normal." confirmLabel="Mark safe" minLength={0} action={(r) => clearRiskAction(orderId, r)} presets={["Called buyer, confirmed", "Known repeat customer", "Shared address is a family member"]} />
      <ReasonButton size="sm" variant="destructive" label={cancellable ? "Cancel order" : "Confirm fraud"} title="Confirm fraud?" description={cancellable ? "The order is cancelled and anything paid is refunded." : "The order has moved on, so it stays as is; the decision is recorded."} confirmLabel="Confirm" action={(r) => confirmFraudAction(orderId, r, false)} presets={["Fake COD order", "Buyer unreachable", "Multiple fake accounts"]} />
      <ReasonButton size="sm" variant="destructive" label="Cancel + suspend buyer" title="Cancel and suspend the buyer?" description="Cancels the order (if possible), suspends the account and signs it out everywhere." confirmLabel="Cancel and suspend" action={(r) => confirmFraudAction(orderId, r, true)} presets={["Fake COD order", "Multiple fake accounts", "Stolen payment method"]} />
    </div>
  );
}

export function ErrorStatusButtons({ id, status }: { id: string; status: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {status !== "RESOLVED" && <ActionButton size="sm" action={() => setErrorStatusAction(id, "RESOLVED")}>Mark resolved</ActionButton>}
      {status !== "IGNORED" && <ActionButton size="sm" variant="outline" action={() => setErrorStatusAction(id, "IGNORED")} confirm={{ title: "Ignore this error?", description: "It keeps counting but won't alert anyone again." }}>Ignore</ActionButton>}
      {status !== "OPEN" && <ActionButton size="sm" variant="ghost" action={() => setErrorStatusAction(id, "OPEN")}>Reopen</ActionButton>}
    </div>
  );
}
