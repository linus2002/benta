"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Flag, MessageCircle, ThumbsUp, UserPlus, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { NativeSelect } from "@/components/common/primitives";
import { useRun } from "@/components/common/client";
import { cn } from "@/lib/utils";
import { askQuestionAction, voteHelpfulAction, toggleFollowStoreAction, openChatAction, reportAction, claimVoucherAction } from "@/server/actions/buyer";

export function AskQuestion({ productId, loggedIn, next }: { productId: string; loggedIn: boolean; next: string }) {
  const router = useRouter();
  if (!loggedIn)
    return <Button variant="outline" size="sm" onClick={() => router.push(`/login?next=${encodeURIComponent(next)}`)}>Log in to ask a question</Button>;
  return (
    <ActionForm action={askQuestionAction} resetOnSuccess className="flex flex-col gap-2 sm:flex-row sm:items-start">
      {(s) => (
        <>
          <input type="hidden" name="productId" value={productId} />
          <Field name="question" errors={fieldErrors(s)} className="flex-1">
            <Textarea name="question" placeholder="Ask the seller about size, compatibility, shipping…" rows={2} maxLength={500} required />
          </Field>
          <SubmitButton>Ask</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function HelpfulButton({ reviewId, count, voted, loggedIn }: { reviewId: string; count: number; voted: boolean; loggedIn: boolean }) {
  const { run, pending } = useRun();
  const [state, setState] = useState({ count, voted });
  return (
    <Button
      variant="ghost"
      size="xs"
      disabled={pending || !loggedIn}
      title={loggedIn ? undefined : "Log in to vote"}
      onClick={() =>
        run(() => voteHelpfulAction(reviewId), {
          refresh: false,
          onSuccess: (on) => setState((s) => ({ voted: on, count: s.count + (on ? 1 : -1) })),
        })
      }
      className={cn(state.voted && "text-primary")}
    >
      <ThumbsUp className={cn(state.voted && "fill-primary/20")} /> Helpful ({state.count})
    </Button>
  );
}

export function FollowStoreButton({ storeId, following, loggedIn, next, size = "sm" }: { storeId: string; following: boolean; loggedIn: boolean; next: string; size?: "sm" | "default" }) {
  const router = useRouter();
  const { run, pending } = useRun();
  const [on, setOn] = useState(following);
  return (
    <Button
      variant={on ? "secondary" : "outline"}
      size={size}
      disabled={pending}
      onClick={() => {
        if (!loggedIn) return router.push(`/login?next=${encodeURIComponent(next)}`);
        run(() => toggleFollowStoreAction(storeId), { onSuccess: setOn });
      }}
    >
      {on ? <UserCheck /> : <UserPlus />} {on ? "Following" : "Follow"}
    </Button>
  );
}

export function ChatSellerButton({ storeId, productId, orderId, loggedIn, next, isOwner, variant = "outline", size = "sm", label = "Chat" }: { storeId: string; productId?: string; orderId?: string; label?: string; loggedIn: boolean; next: string; isOwner?: boolean; variant?: "outline" | "default"; size?: "sm" | "default" }) {
  const router = useRouter();
  const { run, pending } = useRun();
  if (isOwner) return null;
  return (
    <Button
      variant={variant}
      size={size}
      disabled={pending}
      onClick={() => {
        if (!loggedIn) return router.push(`/login?next=${encodeURIComponent(next)}`);
        run(() => openChatAction(storeId, { productId, orderId }), { refresh: false });
      }}
    >
      <MessageCircle /> {label}
    </Button>
  );
}

const REASONS = {
  PRODUCT: ["Counterfeit / fake item", "Prohibited item", "Misleading description", "Wrong category", "Other"],
  STORE: ["Scam or fraud", "Selling counterfeit items", "Abusive behaviour", "Other"],
  REVIEW: ["Spam or fake review", "Offensive content", "Not about the product", "Other"],
  POST: ["Spam", "Offensive content", "Scam or fraud", "Other"],
  USER: ["Harassment", "Scam or fraud", "Spam", "Other"],
  MESSAGE: ["Harassment", "Scam or fraud", "Spam", "Other"],
} as const;

export function ReportButton({ targetType, targetId, loggedIn, label = "Report" }: { targetType: keyof typeof REASONS; targetId: string; loggedIn: boolean; label?: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(REASONS[targetType][0]);
  const [details, setDetails] = useState("");
  const { run, pending } = useRun();
  if (!loggedIn) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="xs" className="text-muted-foreground" />}>
        <Flag /> {label}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Report</DialogTitle>
          <DialogDescription>Reports are confidential. Our trust &amp; safety team reviews every report.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => reportAction({ targetType, targetId, reason, details: details || undefined }), { refresh: false, onSuccess: () => setOpen(false) });
          }}
        >
          <NativeSelect value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason">
            {REASONS[targetType].map((r) => <option key={r}>{r}</option>)}
          </NativeSelect>
          <Textarea placeholder="Add details (optional)" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} />
          <Button type="submit" className="w-full" disabled={pending}>Submit report</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ClaimVoucherButton({ voucherId, claimed, loggedIn, next }: { voucherId: string; claimed: boolean; loggedIn: boolean; next: string }) {
  const router = useRouter();
  const { run, pending } = useRun();
  const [done, setDone] = useState(claimed);
  return (
    <Button
      size="xs"
      variant={done ? "secondary" : "default"}
      disabled={pending || done}
      onClick={() => {
        if (!loggedIn) return router.push(`/login?next=${encodeURIComponent(next)}`);
        run(() => claimVoucherAction(voucherId), { refresh: false, onSuccess: () => setDone(true) });
      }}
    >
      {done ? "Claimed" : "Claim"}
    </Button>
  );
}
