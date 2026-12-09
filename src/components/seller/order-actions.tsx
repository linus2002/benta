"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionButton, useRun } from "@/components/common/client";
import { NativeSelect } from "@/components/common/primitives";
import { arrangeShipmentAction, confirmReturnReceivedAction, handToCourierAction, respondReturnAction, sellerCancelAction } from "@/server/actions/seller";

const CANCEL_REASONS = ["Out of stock", "Unable to ship to this address", "Pricing error", "Buyer requested cancellation", "Suspected fraudulent order", "Other"];

export function ArrangeShipment({ orderId, courier, integrated, sandbox }: { orderId: string; courier: string; integrated: boolean; sandbox?: boolean }) {
  const [open, setOpen] = useState(false);
  const [tracking, setTracking] = useState("");
  const { run, pending } = useRun();
  if (integrated)
    return (
      <ActionButton
        action={() => arrangeShipmentAction(orderId)}
        confirm={courier === "INHOUSE" ? undefined : { title: `Book ${courier} pickup?`, description: sandbox ? "Development sandbox: a simulated courier will be booked. No real pickup happens." : `${courier} will be booked for pickup from your store address.` }}
      >
        {courier === "INHOUSE" ? "Arrange shipment" : `Book ${courier} pickup`}
      </ActionButton>
    );
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>Arrange shipment</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ship with {courier}</DialogTitle>
          <DialogDescription>{courier} isn&apos;t connected for automatic booking. Book the pickup with {courier}, then enter the tracking number here.</DialogDescription>
        </DialogHeader>
        <Input value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Tracking number" aria-label="Tracking number" maxLength={40} />
        <Button disabled={pending || tracking.trim().length < 4} onClick={() => run(() => arrangeShipmentAction(orderId, tracking), { onSuccess: () => setOpen(false) })}>Save & mark ready to ship</Button>
      </DialogContent>
    </Dialog>
  );
}

export function HandToCourier({ orderId, courier }: { orderId: string; courier: string }) {
  return <ActionButton action={() => handToCourierAction(orderId)} confirm={{ title: `Handed to ${courier}?`, description: "Confirm the courier has picked up the parcel. The buyer will be notified it's on the way." }}>Mark as shipped</ActionButton>;
}

export function SellerCancel({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(CANCEL_REASONS[0]);
  const { run, pending } = useRun();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" />}>Cancel order</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel this order?</DialogTitle>
          <DialogDescription>The buyer is refunded in full if they paid online. Frequent seller cancellations lower your store&apos;s ranking.</DialogDescription>
        </DialogHeader>
        <NativeSelect value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
          {CANCEL_REASONS.map((r) => <option key={r}>{r}</option>)}
        </NativeSelect>
        <Button variant="destructive" disabled={pending} onClick={() => run(() => sellerCancelAction(orderId, reason), { onSuccess: () => setOpen(false) })}>Cancel order</Button>
      </DialogContent>
    </Dialog>
  );
}

export function RespondReturn({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState<"approve" | "reject" | null>(null);
  const [note, setNote] = useState("");
  const { run, pending } = useRun();
  return (
    <>
      <Button onClick={() => { setNote("Please ship the item back with all accessories. We'll refund once received."); setOpen("approve"); }}>Approve return</Button>
      <Button variant="outline" onClick={() => { setNote(""); setOpen("reject"); }}>Decline</Button>
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{open === "approve" ? "Approve return" : "Decline return"}</DialogTitle>
            <DialogDescription>{open === "approve" ? "Tell the buyer how to send the item back." : "Explain why. The buyer can escalate to Palengke by opening a dispute."}</DialogDescription>
          </DialogHeader>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} maxLength={500} aria-label="Note to buyer" />
          <Button variant={open === "reject" ? "destructive" : "default"} disabled={pending || (open === "reject" && note.trim().length < 5)}
            onClick={() => run(() => respondReturnAction(orderId, open === "approve", note), { onSuccess: () => setOpen(null) })}>
            {open === "approve" ? "Approve" : "Decline return"}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ConfirmReturnReceived({ orderId, amount }: { orderId: string; amount: string }) {
  return <ActionButton action={() => confirmReturnReceivedAction(orderId)} confirm={{ title: "Item received?", description: `Stock is restored and the buyer is refunded ${amount}. This can't be undone.`, confirmLabel: "Confirm & refund" }}>Confirm item received</ActionButton>;
}
