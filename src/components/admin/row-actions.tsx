"use client";

import { ActionButton } from "@/components/common/client";
import { ReasonButton } from "@/components/admin/admin-ui";
import { decidePayoutAction, markRefundSentAction, retryRefundAction } from "@/server/actions/admin";

export function PayoutActions({ id, status, payee }: { id: string; status: string; payee: string }) {
  return (
    <div className="flex flex-wrap justify-end gap-2">
      {status === "REQUESTED" && <ActionButton size="sm" variant="outline" action={() => decidePayoutAction(id, "approve", "")}>Approve</ActionButton>}
      {(status === "REQUESTED" || status === "APPROVED") && (
        <>
          <ReasonButton size="sm" variant="default" input="input" label="Mark paid" title={`Paid to ${payee}?`} description="Send the money first (GCash/Maya/bank), then enter the transfer reference." placeholder="Transfer reference no." minLength={4} confirmLabel="Mark as paid" action={(ref) => decidePayoutAction(id, "paid", ref)} />
          <ReasonButton size="sm" variant="destructive" label="Reject" title="Reject payout?" description="The amount is returned to their balance." confirmLabel="Reject" action={(r) => decidePayoutAction(id, "reject", r)} presets={["Account name doesn't match", "Invalid account number", "Under investigation"]} />
        </>
      )}
    </div>
  );
}

export function RefundActions({ id, status, cod }: { id: string; status: string; cod: boolean }) {
  if (status === "FAILED") return <ActionButton size="sm" variant="outline" action={() => retryRefundAction(id)}>Retry</ActionButton>;
  if (status === "PENDING" && cod) return <ReasonButton size="sm" input="input" label="Mark sent" title="COD refund sent?" description="Send the refund to the buyer (GCash or bank) and enter the reference." placeholder="Transfer reference no." minLength={4} confirmLabel="Mark as sent" action={(ref) => markRefundSentAction(id, ref)} />;
  return null;
}
