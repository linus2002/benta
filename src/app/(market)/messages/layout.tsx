import { Suspense } from "react";
import { requireUserPage } from "@/server/auth/guards";
import { listConversations } from "@/server/chat/service";
import { ConversationList } from "@/components/chat/conversation-list";
import { Skeleton } from "@/components/ui/skeleton";

async function Sidebar() {
  const user = await requireUserPage("/messages");
  // Buyer inbox: conversations where I'm the buyer. (Store inboxes live in Seller Center.)
  const all = await listConversations(user.id);
  return <ConversationList items={all.filter((c) => c.asBuyer)} basePath="/messages" />;
}

export default function MessagesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="container-page py-4">
      <div className="grid h-[calc(100dvh-12rem)] min-h-[480px] overflow-hidden rounded-xl border bg-card md:grid-cols-[300px_1fr]">
        <aside className="hidden overflow-y-auto border-r md:block">
          <p className="border-b px-4 py-3 font-semibold">Chats</p>
          <Suspense fallback={<div className="space-y-2 p-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>}>
            <Sidebar />
          </Suspense>
        </aside>
        <section className="min-h-0">{children}</section>
      </div>
    </div>
  );
}
