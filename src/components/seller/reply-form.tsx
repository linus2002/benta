"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useRun } from "@/components/common/client";
import { answerQuestionAction, replyReviewAction } from "@/server/actions/seller";

/** Inline reply box for product questions and reviews. */
export function ReplyForm({ kind, id, initial, placeholder }: { kind: "question" | "review"; id: string; initial?: string | null; placeholder: string }) {
  const [editing, setEditing] = useState(!initial);
  const [text, setText] = useState(initial ?? "");
  const { run, pending } = useRun();
  if (!editing)
    return (
      <div className="rounded-lg bg-muted/60 p-3 text-sm">
        <p className="text-xs font-medium text-muted-foreground">Your {kind === "question" ? "answer" : "reply"}</p>
        <p className="whitespace-pre-line">{initial}</p>
        <Button variant="link" size="sm" className="h-auto px-0" onClick={() => setEditing(true)}>Edit</Button>
      </div>
    );
  const send = () => run(() => (kind === "question" ? answerQuestionAction(id, text) : replyReviewAction(id, text)), { onSuccess: () => setEditing(false) });
  return (
    <div className="space-y-2">
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={1000} placeholder={placeholder} aria-label={placeholder} />
      <div className="flex gap-2">
        <Button size="sm" disabled={pending || text.trim().length < 2} onClick={send}>{kind === "question" ? "Post answer" : "Post reply"}</Button>
        {initial && <Button size="sm" variant="ghost" onClick={() => { setText(initial); setEditing(false); }}>Cancel</Button>}
      </div>
    </div>
  );
}
