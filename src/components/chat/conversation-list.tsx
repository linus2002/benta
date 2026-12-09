import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { formatDistanceToNowStrict } from "date-fns";

export type ConversationSummary = {
  id: string; title: string; subtitle: string | null; avatar: string | null;
  last: { text: string; at: Date; mine: boolean } | null; unread: boolean;
};

export function ConversationList({ items, activeId, basePath }: { items: ConversationSummary[]; activeId?: string; basePath: string }) {
  if (items.length === 0)
    return (
      <div className="flex flex-col items-center p-8 text-center text-sm text-muted-foreground">
        <MessageCircle className="mb-2 size-8 opacity-50" />
        No conversations yet.
      </div>
    );
  return (
    <ul className="divide-y">
      {items.map((c) => (
        <li key={c.id}>
          <Link href={`${basePath}/${c.id}`} className={cn("flex items-center gap-3 px-3 py-3 hover:bg-muted/60", c.id === activeId && "bg-primary/5")}>
            <Avatar className="size-10"><AvatarImage src={c.avatar ?? undefined} alt="" /><AvatarFallback>{c.title[0]}</AvatarFallback></Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className={cn("truncate text-sm", c.unread && "font-semibold")}>{c.title}</p>
                {c.last && <span className="shrink-0 text-[11px] text-muted-foreground">{formatDistanceToNowStrict(c.last.at)}</span>}
              </div>
              <p className={cn("truncate text-xs", c.unread ? "text-foreground" : "text-muted-foreground")}>
                {c.subtitle && <span className="mr-1 rounded bg-muted px-1">{c.subtitle}</span>}
                {c.last ? `${c.last.mine ? "You: " : ""}${c.last.text}` : "Say hello 👋"}
              </p>
            </div>
            {c.unread && <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
          </Link>
        </li>
      ))}
    </ul>
  );
}
