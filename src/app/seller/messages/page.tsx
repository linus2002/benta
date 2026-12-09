import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { MessageCircle } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { db } from "@/server/db";
import { listConversations, openConversation } from "@/server/chat/service";
import { ConversationList } from "@/components/chat/conversation-list";

export const metadata: Metadata = { title: "Messages" };

export default async function SellerMessagesPage({ searchParams }: { searchParams: Promise<{ buyer?: string }> }) {
  await io();
  const ctx = await sellerPage("chat", "/seller/messages");
  const { buyer } = await searchParams;
  if (buyer) {
    // Sellers may start a chat only with buyers who ordered from them.
    const order = await db.order.findFirst({ where: { storeId: ctx.store.id, buyerId: buyer }, orderBy: { createdAt: "desc" }, select: { id: true } });
    if (order && ctx.store.status === "ACTIVE") redirect(`/seller/messages/${await openConversation(buyer, ctx.store.id, { orderId: order.id })}`);
  }
  const items = await listConversations(ctx.user.id, { storeId: ctx.store.id });
  return (
    <>
      <div className="h-full overflow-y-auto md:hidden"><ConversationList items={items} basePath="/seller/messages" /></div>
      <div className="hidden h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground md:flex">
        <MessageCircle className="size-10 opacity-40" />
        Select a conversation to reply.
      </div>
    </>
  );
}
