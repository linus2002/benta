"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Ban, CheckCheck, ImagePlus, Loader2, MoreVertical, Package, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Img } from "@/components/common/primitives";
import { uploadFile, useRealtime } from "@/components/common/client";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";
import { format, isSameDay } from "date-fns";
import { markConversationReadAction, sendMessageAction, setBlockedAction } from "@/server/actions/buyer";

export type ChatMessage = {
  id: string; body: string | null; attachments: string[]; productId: string | null; orderId: string | null; createdAt: string | Date;
  sender: { id: string; name: string; avatarUrl: string | null };
};
type ProductRef = { id: string; slug: string; name: string; basePrice: number; images: { url: string }[] };
type OrderRef = { id: string; number: string; status: string; total: number };

export function ChatThread({
  conversationId, meId, title, subtitle, online, initialMessages, products, orders, otherLastRead, blocked, orderLinkBase,
}: {
  conversationId: string; meId: string; title: string; subtitle?: React.ReactNode; online: boolean;
  initialMessages: ChatMessage[]; products: ProductRef[]; orders: OrderRef[]; otherLastRead: number; blocked: boolean;
  /** "/account/orders" for buyers, "/seller/orders" for store agents */
  orderLinkBase: string;
}) {
  const router = useRouter();
  const [messages, setMessages] = useState(initialMessages);
  const [readAt, setReadAt] = useState(otherLastRead);
  const [text, setText] = useState("");
  const [sending, startSend] = useTransition();
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const productMap = new Map(products.map((p) => [p.id, p]));
  const orderMap = new Map(orders.map((o) => [o.id, o]));

  // Reset when the server sends a fresh list (navigation/refresh), without an effect.
  const [seenInitial, setSeenInitial] = useState(initialMessages);
  if (seenInitial !== initialMessages) {
    setSeenInitial(initialMessages);
    setMessages(initialMessages);
  }
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [messages.length]);
  useEffect(() => { void markConversationReadAction(conversationId); }, [conversationId]);

  useRealtime(`conv=${conversationId}`, (e) => {
    if (e.channel !== `conv:${conversationId}`) return;
    if (e.type === "message") {
      const m = e.message as ChatMessage;
      setMessages((list) => (list.some((x) => x.id === m.id) ? list : [...list, m]));
      if (m.sender.id !== meId) void markConversationReadAction(conversationId);
      // Unknown product/order card → fetch fresh server data.
      if ((m.productId && !productMap.has(m.productId)) || (m.orderId && !orderMap.has(m.orderId))) router.refresh();
    }
    if (e.type === "read" && e.userId !== meId) setReadAt(new Date(e.at as string).getTime());
  });

  const send = (input: { body?: string; attachments?: string[] }) =>
    startSend(async () => {
      const r = await sendMessageAction(conversationId, input);
      if (!r.ok) toast.error(r.error);
      else if (input.body) setText("");
    });

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const urls: string[] = [];
      for (const f of Array.from(files).slice(0, 6)) urls.push(await uploadFile(f, "chat", "image"));
      send({ attachments: urls });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const lastMine = [...messages].reverse().find((m) => m.sender.id === meId);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{title}</p>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className={cn("size-2 rounded-full", online ? "bg-success" : "bg-muted-foreground/40")} />
            {online ? "Online" : "Offline"}{subtitle && <> · {subtitle}</>}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Conversation options" />}><MoreVertical /></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={async () => { const r = await setBlockedAction(conversationId, !blocked); if (r.ok) { toast.success(r.message); router.refresh(); } else toast.error(r.error); }}>
              <Ban /> {blocked ? "Unblock" : "Block"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      <div className="flex-1 space-y-2 overflow-y-auto bg-surface/50 p-4">
        {messages.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">Start the conversation. Please keep transactions on Palengke for buyer protection.</p>}
        {messages.map((m, i) => {
          const mine = m.sender.id === meId;
          const at = new Date(m.createdAt);
          const prev = messages[i - 1];
          const showDay = !prev || !isSameDay(new Date(prev.createdAt), at);
          const product = m.productId ? productMap.get(m.productId) : null;
          const order = m.orderId ? orderMap.get(m.orderId) : null;
          return (
            <div key={m.id}>
              {showDay && <p className="my-3 text-center text-[11px] text-muted-foreground">{format(at, "EEE, MMM d")}</p>}
              <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[80%] space-y-1.5 rounded-2xl px-3 py-2 text-sm shadow-xs", mine ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm bg-card")}>
                  {!mine && <p className="text-[11px] font-medium opacity-70">{m.sender.name}</p>}
                  {product && (
                    <Link href={`/product/${product.slug}`} className="flex items-center gap-2 rounded-lg bg-background/90 p-2 text-foreground">
                      <Img src={product.images[0]?.url} alt="" className="size-12 rounded" />
                      <span className="min-w-0"><span className="line-clamp-2 text-xs">{product.name}</span><span className="text-xs font-semibold">{peso(product.basePrice)}</span></span>
                    </Link>
                  )}
                  {m.productId && !product && <p className="text-xs italic opacity-80">Shared a product</p>}
                  {order && (
                    <Link href={`${orderLinkBase}/${order.id}`} className="flex items-center gap-2 rounded-lg bg-background/90 p-2 text-xs text-foreground">
                      <Package className="size-5 text-primary" />
                      <span>Order {order.number}<br /><span className="text-muted-foreground">{order.status.replaceAll("_", " ").toLowerCase()} · {peso(order.total)}</span></span>
                    </Link>
                  )}
                  {m.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {m.attachments.map((a) => <a key={a} href={a} target="_blank" rel="noreferrer"><Img src={a} alt="Attachment" className="size-32 rounded-lg" /></a>)}
                    </div>
                  )}
                  {m.body && <p className="break-words whitespace-pre-wrap">{m.body}</p>}
                  <p className={cn("flex items-center justify-end gap-1 text-[10px]", mine ? "text-primary-foreground/70" : "text-muted-foreground")}>
                    {format(at, "h:mm a")}
                    {mine && m.id === lastMine?.id && at.getTime() <= readAt && <CheckCheck className="size-3" aria-label="Seen" />}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {blocked ? (
        <p className="border-t p-4 text-center text-sm text-muted-foreground">You blocked this conversation. Unblock to send messages.</p>
      ) : (
        <form
          className="flex items-end gap-2 border-t p-3"
          onSubmit={(e) => { e.preventDefault(); if (text.trim()) send({ body: text }); }}
        >
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => onFiles(e.target.files)} />
          <Button type="button" variant="ghost" size="icon" onClick={() => fileRef.current?.click()} disabled={uploading} aria-label="Send photo">
            {uploading ? <Loader2 className="animate-spin" /> : <ImagePlus />}
          </Button>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (text.trim()) send({ body: text }); } }}
            rows={1}
            maxLength={2000}
            placeholder="Type a message"
            className="max-h-32 min-h-9 resize-none"
            aria-label="Message"
          />
          <Button type="submit" size="icon" disabled={sending || !text.trim()} aria-label="Send"><Send /></Button>
        </form>
      )}
    </div>
  );
}
