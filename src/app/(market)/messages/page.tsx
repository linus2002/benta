import type { Metadata } from "next";
import { MessageCircle } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { listConversations } from "@/server/chat/service";
import { ConversationList } from "@/components/chat/conversation-list";

export const metadata: Metadata = { title: "Messages" };

export default async function MessagesPage() {
  const user = await requireUserPage("/messages");
  const all = (await listConversations(user.id)).filter((c) => c.asBuyer);
  return (
    <>
      {/* Mobile: list; desktop: placeholder (list is in the sidebar) */}
      <div className="h-full overflow-y-auto md:hidden"><ConversationList items={all} basePath="/messages" /></div>
      <div className="hidden h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground md:flex">
        <MessageCircle className="size-10 opacity-40" />
        Select a conversation, or tap “Chat” on any product or store page.
      </div>
    </>
  );
}
