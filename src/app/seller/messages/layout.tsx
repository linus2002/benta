import { Suspense } from "react";
import { listConversations, syncStoreAgentMembership } from "@/server/chat/service";
import { sellerPage } from "@/server/seller/page";
import { ConversationList } from "@/components/chat/conversation-list";
import { Skeleton } from "@/components/ui/skeleton";

async function Sidebar() {
  const ctx = await sellerPage("chat", "/seller/messages");
  // Staff given chat access after conversations began aren't members yet.
  if (!ctx.isOwner) await syncStoreAgentMembership(ctx.store.id, ctx.user.id);
  const items = await listConversations(ctx.user.id, { storeId: ctx.store.id });
  return <ConversationList items={items} basePath="/seller/messages" />;
}

export default function SellerMessagesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid h-[calc(100dvh-8rem)] min-h-[480px] overflow-hidden rounded-xl border bg-card md:grid-cols-[300px_1fr]">
      <aside className="hidden overflow-y-auto border-r md:block">
        <p className="border-b px-4 py-3 font-semibold">Customer chats</p>
        <Suspense fallback={<div className="space-y-2 p-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>}>
          <Sidebar />
        </Suspense>
      </aside>
      <section className="min-h-0">{children}</section>
    </div>
  );
}
