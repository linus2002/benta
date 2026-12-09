import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { sellerPage } from "@/server/seller/page";
import { getConversation } from "@/server/chat/service";
import { db } from "@/server/db";
import { ChatThread } from "@/components/chat/chat-thread";

export const metadata: Metadata = { title: "Chat" };

export default async function SellerConversationPage({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const { id } = await params;
  const ctx = await sellerPage("chat", `/seller/messages/${id}`);
  const owned = await db.conversation.count({ where: { id, storeId: ctx.store.id } });
  if (!owned) notFound();
  const c = await getConversation(ctx.user.id, id);
  if (!c) notFound();
  return (
    <ChatThread
      conversationId={c.id}
      meId={ctx.user.id}
      title={c.title}
      subtitle={c.order ? `Re: order ${c.order.number}` : undefined}
      online={c.online}
      initialMessages={c.messages.map((m) => ({ id: m.id, body: m.body, attachments: m.attachments, productId: m.productId, orderId: m.orderId, createdAt: m.createdAt, sender: m.sender }))}
      products={c.products}
      orders={c.orders}
      otherLastRead={c.otherLastRead}
      blocked={c.blocked}
      orderLinkBase="/seller/orders"
    />
  );
}
