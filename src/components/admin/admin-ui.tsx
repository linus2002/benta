"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useRun } from "@/components/common/client";
import type { ActionResult } from "@/server/errors";

/**
 * Button → dialog asking for a reason/note → runs a (bound) server action with it.
 * `action` must be a server action (optionally `.bind`-ed) so it can be passed from server components.
 */
export function ReasonButton({ action, label, title, description, placeholder, minLength = 5, confirmLabel, variant = "outline", size = "sm", input = "textarea", presets }: {
  action: (reason: string) => Promise<ActionResult<unknown>>;
  label: React.ReactNode; title: string; description?: string; placeholder?: string; minLength?: number; confirmLabel?: string;
  variant?: React.ComponentProps<typeof Button>["variant"]; size?: React.ComponentProps<typeof Button>["size"]; input?: "textarea" | "input"; presets?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const { run, pending } = useRun();
  const ok = text.trim().length >= minLength;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant={variant} size={size} />}>{label}</DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle>{description && <DialogDescription>{description}</DialogDescription>}</DialogHeader>
        {presets && <div className="flex flex-wrap gap-2">{presets.map((p) => <Button key={p} size="sm" variant={text === p ? "default" : "outline"} onClick={() => setText(p)}>{p}</Button>)}</div>}
        {input === "textarea"
          ? <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} rows={4} maxLength={1000} aria-label={title} />
          : <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} maxLength={200} aria-label={title} />}
        <Button variant={variant === "destructive" ? "destructive" : "default"} disabled={pending || !ok} onClick={() => run(() => action(text.trim()), { onSuccess: () => { setOpen(false); setText(""); } })}>
          {confirmLabel ?? "Confirm"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
