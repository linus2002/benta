"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { MediaUploader } from "@/components/common/uploader";
import { cn } from "@/lib/utils";
import { createReviewAction } from "@/server/actions/buyer";

function StarInput({ name, label, required }: { name: string; label: string; required?: boolean }) {
  const [v, setV] = useState(0);
  const [hover, setHover] = useState(0);
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">{label}{required && <span className="text-sale">*</span>}</span>
      <div className="flex" role="radiogroup" aria-label={label} onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button key={i} type="button" role="radio" aria-checked={v === i} aria-label={`${i} star${i > 1 ? "s" : ""}`} onClick={() => setV(i)} onMouseEnter={() => setHover(i)} className="p-0.5">
            <Star className={cn("size-6", (hover || v) >= i ? "fill-rating text-rating" : "text-muted-foreground/40")} />
          </button>
        ))}
      </div>
      {v > 0 && <input type="hidden" name={name} value={v} />}
    </div>
  );
}

export function ReviewDialog({ orderItemId, productName }: { orderItemId: string; productName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>Write review</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle className="line-clamp-2">Rate {productName}</DialogTitle></DialogHeader>
        <ActionForm action={createReviewAction} onSuccess={() => setOpen(false)} className="space-y-4">
          {(s) => {
            const e = fieldErrors(s);
            return (
              <>
                <input type="hidden" name="orderItemId" value={orderItemId} />
                <Field name="rating" errors={e}><StarInput name="rating" label="Product quality" required /></Field>
                <StarInput name="sellerRating" label="Seller service" />
                <StarInput name="deliveryRating" label="Delivery speed" />
                <Field name="body" errors={e} label="Your review">
                  <Textarea name="body" rows={4} maxLength={2000} placeholder="What did you like or dislike? How's the quality?" />
                </Field>
                <MediaUploader name="media" folder="reviews" max={6} accept="media" />
                <SubmitButton className="w-full">Submit review</SubmitButton>
              </>
            );
          }}
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
