"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionButton, useRun } from "@/components/common/client";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { NativeSelect } from "@/components/common/primitives";
import { MediaUploader } from "@/components/common/uploader";
import { cancelOrderAction, confirmReceivedAction, openDisputeAction, requestReturnAction } from "@/server/actions/buyer";

const CANCEL_REASONS = ["Changed my mind", "Found a cheaper price", "Need to change address", "Ordered by mistake", "Seller asked me to cancel", "Other"];
const RETURN_REASONS = ["Item damaged", "Wrong item received", "Item not as described", "Missing parts / accessories", "Defective / not working", "Counterfeit item"];
const DISPUTE_REASONS = ["Seller unresponsive to return", "Order not received", "Return rejected unfairly", "Suspected counterfeit", "Other"];

export function CancelOrder({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState(CANCEL_REASONS[0]);
  const { run, pending } = useRun();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" />}>Cancel order</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel this order?</DialogTitle>
          <DialogDescription>Paid online orders are refunded to the original payment method.</DialogDescription>
        </DialogHeader>
        <NativeSelect value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
          {CANCEL_REASONS.map((r) => <option key={r}>{r}</option>)}
        </NativeSelect>
        <Button variant="destructive" disabled={pending} onClick={() => run(() => cancelOrderAction(orderId, reason), { onSuccess: () => setOpen(false) })}>
          Confirm cancellation
        </Button>
      </DialogContent>
    </Dialog>
  );
}

export function ConfirmReceived({ orderId }: { orderId: string }) {
  return (
    <ActionButton
      action={() => confirmReceivedAction(orderId)}
      confirm={{ title: "Confirm you received this order?", description: "Payment will be released to the seller. You can still rate the items afterwards.", confirmLabel: "Order received" }}
    >
      Order received
    </ActionButton>
  );
}

export function RequestReturn({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" />}>Return / refund</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Request a return</DialogTitle>
          <DialogDescription>Add photos to help the seller review faster. Refunds go back to your original payment method.</DialogDescription>
        </DialogHeader>
        <ActionForm action={requestReturnAction} onSuccess={() => setOpen(false)} className="space-y-3">
          {(s) => (
            <>
              <input type="hidden" name="orderId" value={orderId} />
              <Field label="Reason" name="reason" errors={fieldErrors(s)}>
                <NativeSelect name="reason" defaultValue="">
                  <option value="" disabled>Choose a reason</option>
                  {RETURN_REASONS.map((r) => <option key={r}>{r}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Details" name="details" errors={fieldErrors(s)}>
                <Textarea name="details" maxLength={1000} placeholder="Describe the problem" />
              </Field>
              <Field label="Photos / video" name="evidence" errors={fieldErrors(s)}>
                <MediaUploader name="evidence" folder="returns" max={6} accept="media" />
              </Field>
              <SubmitButton className="w-full">Submit request</SubmitButton>
            </>
          )}
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}

export function OpenDispute({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" className="text-muted-foreground" />}>Escalate to support</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Open a dispute</DialogTitle>
          <DialogDescription>Our support team will review the order history and messages, then decide within 3 business days.</DialogDescription>
        </DialogHeader>
        <ActionForm action={openDisputeAction} onSuccess={() => setOpen(false)} className="space-y-3">
          {(s) => (
            <>
              <input type="hidden" name="orderId" value={orderId} />
              <Field label="Reason" name="reason" errors={fieldErrors(s)}>
                <NativeSelect name="reason">{DISPUTE_REASONS.map((r) => <option key={r}>{r}</option>)}</NativeSelect>
              </Field>
              <Field label="What happened?" name="details" errors={fieldErrors(s)}>
                <Textarea name="details" maxLength={2000} required />
              </Field>
              <SubmitButton className="w-full">Open dispute</SubmitButton>
            </>
          )}
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
