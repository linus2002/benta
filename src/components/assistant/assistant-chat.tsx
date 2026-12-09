"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Bot, Loader2, RotateCcw, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ProductCard } from "@/components/product/product-card";
import type { ProductCard as Card } from "@/server/catalog/service";
import { askAssistantAction } from "@/server/actions/assistant";
import { cn } from "@/lib/utils";

type Turn = { role: "user" | "assistant"; content: string; products: Card[] };

const SUGGESTIONS = ["Wireless earbuds under ₱1,500", "Gift ideas for a coffee lover", "Best-selling rice cooker", "How do returns work?"];

export function AssistantChat({ initial, conversationId: initialId, loggedIn, provider }: { initial: Turn[]; conversationId: string | null; loggedIn: boolean; provider: "anthropic" | "fallback" }) {
  const [turns, setTurns] = useState<Turn[]>(initial);
  const [conversationId, setConversationId] = useState(initialId);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => end.current?.scrollIntoView({ behavior: "smooth", block: "end" }), [turns.length, pending]);

  const send = (msg: string) => {
    const message = msg.trim();
    if (!message || pending) return;
    const history = turns.map((t) => ({ role: t.role, content: t.content })).slice(-18);
    setTurns((t) => [...t, { role: "user", content: message, products: [] }]);
    setText("");
    start(async () => {
      const r = await askAssistantAction({ message, conversationId, history: loggedIn ? undefined : history });
      if (!r.ok) {
        toast.error(r.error);
        setTurns((t) => t.slice(0, -1));
        setText(message);
        return;
      }
      setConversationId(r.data.conversationId);
      setTurns((t) => [...t, { role: "assistant", content: r.data.reply, products: r.data.products }]);
    });
  };

  return (
    <div className="flex min-h-[70dvh] flex-col rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-2.5">
        <p className="flex items-center gap-2 text-sm font-medium"><Bot className="size-4 text-primary" /> Shopping assistant</p>
        {turns.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => { setTurns([]); setConversationId(null); }}><RotateCcw /> New chat</Button>
        )}
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {turns.length === 0 && (
          <div className="space-y-3 py-8 text-center">
            <Bot className="mx-auto size-10 text-primary" />
            <p className="font-medium">What are you shopping for today?</p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => <Button key={s} variant="outline" size="sm" onClick={() => send(s)}>{s}</Button>)}
            </div>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={cn("flex flex-col gap-2", t.role === "user" ? "items-end" : "items-start")}>
            <p className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-line", t.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted")}>{t.content}</p>
            {t.products.length > 0 && (
              <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-4">{t.products.map((p) => <ProductCard key={p.id} p={p} />)}</div>
            )}
          </div>
        ))}
        {pending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Looking…</p>}
        <div ref={end} />
      </div>
      <form className="flex items-end gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }}
          rows={1}
          maxLength={1000}
          placeholder="e.g. running shoes under ₱3,000"
          aria-label="Message"
          className="max-h-32 min-h-10 resize-none"
        />
        <Button type="submit" size="icon" disabled={pending || !text.trim()} aria-label="Send"><Send /></Button>
      </form>
      <p className="px-4 pb-2 text-[11px] text-muted-foreground">
        {provider === "anthropic" ? "AI answers can be wrong — check product details before buying." : "Basic mode: AI provider not configured, showing catalog matches."}
        {!loggedIn && " Log in to keep your chat history."}
      </p>
    </div>
  );
}
