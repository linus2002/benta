import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUserPage } from "@/server/auth/guards";
import { getConversation } from "@/server/chat/service";
import { ChatThread } from "@/components/chat/chat-thread";

export const metadata: Metadata = { title: "Chat" };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserPage(`/messages/${id}`);
  const c = await getConversation(user.id, id);
  if (!c) notFound();
  // Store agents reply from Seller Center so they act on behalf of the store.
  const orderBase = c.asBuyer ? "/account/orders" : "/seller/orders";
  return (
    <ChatThread
      conversationId={c.id}
      meId={user.id}
      title={c.title}
      subtitle={c.asBuyer && c.store ? <Link href={`/store/${c.store.slug}`} className="underline">Visit store</Link> : undefined}
      online={c.online}
      initialMessages={c.messages.map((m) => ({ id: m.id, body: m.body, attachments: m.attachments, productId: m.productId, orderId: m.orderId, createdAt: m.createdAt, sender: m.sender }))}
      products={c.products}
      orders={c.orders}
      otherLastRead={c.otherLastRead}
      blocked={c.blocked}
      orderLinkBase={orderBase}
    />
  );
}
