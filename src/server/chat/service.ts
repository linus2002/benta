import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { publish, presenceCount } from "@/server/realtime";
import { notify } from "@/server/notifications/service";

/**
 * Buyer ↔ store messaging. One conversation per (store, buyer). Every store agent
 * (owner + staff with the "chat" permission) is a member and can reply as the store.
 * Messages fan out over SSE (`conv:<id>`, `user:<id>`).
 */

async function storeAgents(storeId: string) {
  const store = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { ownerId: true, staff: { where: { permissions: { hasSome: ["chat", "*"] } }, select: { userId: true } } } });
  return [store.ownerId, ...store.staff.map((s) => s.userId)];
}

export async function openConversation(buyerId: string, storeId: string, opts?: { orderId?: string }) {
  const store = await db.store.findUnique({ where: { id: storeId }, select: { id: true, ownerId: true, status: true } });
  if (!store || store.status !== "ACTIVE") throw new AppError("Store not available.", "NOT_FOUND");
  const agents = await storeAgents(storeId);
  if (agents.includes(buyerId)) throw new AppError("That's your own store.", "CONFLICT");
  const blocked = await db.userBlock.findFirst({ where: { OR: [{ blockerId: store.ownerId, blockedId: buyerId }, { blockerId: buyerId, blockedId: store.ownerId }] } });
  if (blocked) throw new AppError("You can't message this store.", "FORBIDDEN");

  const conv = await db.conversation.upsert({
    where: { storeId_buyerId: { storeId, buyerId } },
    create: { storeId, buyerId, orderId: opts?.orderId },
    update: opts?.orderId ? { orderId: opts.orderId } : {},
  });
  await db.conversationMember.createMany({
    data: [{ conversationId: conv.id, userId: buyerId }, ...agents.map((userId) => ({ conversationId: conv.id, userId }))],
    skipDuplicates: true,
  });
  return conv.id;
}

export async function listConversations(userId: string, opts?: { storeId?: string }) {
  const convs = await db.conversation.findMany({
    where: { members: { some: { userId } }, ...(opts?.storeId ? { storeId: opts.storeId } : {}) },
    orderBy: { lastMessageAt: "desc" },
    take: 100,
    include: {
      store: { select: { id: true, name: true, logoUrl: true, slug: true } },
      members: { where: { userId }, select: { lastReadAt: true } },
      messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true, senderId: true, createdAt: true, attachments: true, productId: true, orderId: true } },
    },
  });
  const buyerIds = [...new Set(convs.map((c) => c.buyerId).filter(Boolean) as string[])];
  const buyers = new Map((await db.user.findMany({ where: { id: { in: buyerIds } }, select: { id: true, name: true, avatarUrl: true } })).map((u) => [u.id, u]));
  return convs.map((c) => {
    const asBuyer = c.buyerId === userId;
    const buyer = c.buyerId ? buyers.get(c.buyerId) : undefined;
    const last = c.messages[0];
    const lastRead = c.members[0]?.lastReadAt;
    return {
      id: c.id,
      asBuyer,
      title: asBuyer ? (c.store?.name ?? "Store") : (buyer?.name ?? "Customer"),
      subtitle: asBuyer ? null : c.store?.name ?? null,
      avatar: asBuyer ? (c.store?.logoUrl ?? null) : (buyer?.avatarUrl ?? null),
      last: last
        ? { text: last.body ?? (last.attachments.length ? "📷 Photo" : last.productId ? "🛍️ Shared a product" : last.orderId ? "📦 Shared an order" : ""), at: last.createdAt, mine: last.senderId === userId }
        : null,
      unread: !!last && last.senderId !== userId && (!lastRead || lastRead < last.createdAt),
    };
  });
}

export async function unreadConversationCount(userId: string) {
  const rows = await db.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*)::bigint AS n FROM "ConversationMember" m
     WHERE m."userId" = ${userId}
       AND EXISTS (SELECT 1 FROM "Message" x WHERE x."conversationId" = m."conversationId" AND x."senderId" <> ${userId}
                    AND (m."lastReadAt" IS NULL OR x."createdAt" > m."lastReadAt"))`;
  return Number(rows[0]?.n ?? 0);
}

export async function getConversation(userId: string, conversationId: string) {
  const member = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
  if (!member) return null;
  const c = await db.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    include: {
      store: { select: { id: true, name: true, slug: true, logoUrl: true, ownerId: true } },
      order: { select: { id: true, number: true, status: true, total: true } },
      members: { select: { userId: true, lastReadAt: true, user: { select: { id: true, name: true, lastSeenAt: true } } } },
      messages: { orderBy: { createdAt: "desc" }, take: 200, include: { sender: { select: { id: true, name: true, avatarUrl: true } } } },
    },
  });
  c.messages.reverse();
  const asBuyer = c.buyerId === userId;
  const buyer = c.members.find((m) => m.userId === c.buyerId)?.user ?? null;
  const productIds = [...new Set(c.messages.map((m) => m.productId).filter(Boolean) as string[])];
  const orderIds = [...new Set(c.messages.map((m) => m.orderId).filter(Boolean) as string[])];
  const [products, orders, blocked] = await Promise.all([
    productIds.length ? db.product.findMany({ where: { id: { in: productIds } }, select: { id: true, slug: true, name: true, basePrice: true, images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } } }) : [],
    orderIds.length ? db.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, number: true, status: true, total: true } }) : [],
    db.userBlock.findFirst({ where: { blockerId: userId, blockedId: asBuyer ? c.store?.ownerId : c.buyerId ?? "" } }),
  ]);
  // "Other side": store agents for a buyer; the buyer for store agents.
  const others = c.members.filter((m) => (asBuyer ? m.userId !== userId : m.userId === c.buyerId));
  const online = others.some((o) => presenceCount(`user:${o.userId}`) > 0 || (o.user.lastSeenAt != null && Date.now() - o.user.lastSeenAt.getTime() < 3 * 60_000));
  const otherLastRead = Math.max(0, ...others.map((o) => o.lastReadAt?.getTime() ?? 0));
  return {
    id: c.id, asBuyer, store: c.store, order: c.order, buyer, messages: c.messages, products, orders,
    online, otherLastRead, blocked: !!blocked,
    title: asBuyer ? c.store?.name ?? "Store" : buyer?.name ?? "Customer",
  };
}

export async function sendMessage(userId: string, conversationId: string, input: { body?: string; attachments?: string[]; productId?: string; orderId?: string }) {
  const member = await db.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
    include: { conversation: { include: { members: { select: { userId: true } }, store: { select: { name: true, ownerId: true } } } } },
  });
  if (!member) throw new AppError("Conversation not found.", "NOT_FOUND");
  const conv = member.conversation;
  const body = input.body?.trim().slice(0, 2000) || null;
  if (!body && !input.attachments?.length && !input.productId && !input.orderId) throw new AppError("Message is empty.", "VALIDATION");

  const counterpart = conv.buyerId === userId ? conv.store?.ownerId : conv.buyerId;
  if (counterpart) {
    const blocked = await db.userBlock.findFirst({ where: { OR: [{ blockerId: counterpart, blockedId: userId }, { blockerId: userId, blockedId: counterpart }] } });
    if (blocked) throw new AppError("You can't send messages in this conversation.", "FORBIDDEN");
  }
  if (input.orderId) {
    const own = await db.order.findFirst({ where: { id: input.orderId, buyerId: conv.buyerId ?? "", storeId: conv.storeId ?? "" } });
    if (!own) throw new AppError("Order not found.", "NOT_FOUND");
  }
  if (input.productId) {
    const p = await db.product.findFirst({ where: { id: input.productId, status: "ACTIVE" } });
    if (!p) throw new AppError("Product not found.", "NOT_FOUND");
  }

  const msg = await db.message.create({
    data: { conversationId, senderId: userId, body, attachments: input.attachments?.slice(0, 6) ?? [], productId: input.productId, orderId: input.orderId },
    include: { sender: { select: { id: true, name: true, avatarUrl: true } } },
  });
  await db.$transaction([
    db.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: msg.createdAt } }),
    db.conversationMember.update({ where: { conversationId_userId: { conversationId, userId } }, data: { lastReadAt: msg.createdAt } }),
  ]);

  const senderLabel = conv.buyerId === userId ? msg.sender.name : conv.store?.name ?? msg.sender.name;
  void publish(`conv:${conversationId}`, { type: "message", message: { id: msg.id, body: msg.body, attachments: msg.attachments, productId: msg.productId, orderId: msg.orderId, createdAt: msg.createdAt, sender: msg.sender } });
  for (const m of conv.members) {
    if (m.userId === userId) continue;
    void publish(`user:${m.userId}`, { type: "message", conversationId });
    if (presenceCount(`user:${m.userId}`) === 0) {
      const pending = await db.notification.findFirst({ where: { userId: m.userId, type: "MESSAGE", link: `/messages/${conversationId}`, readAt: null } });
      if (!pending) await notify({ userId: m.userId, type: "MESSAGE", title: `New message from ${senderLabel}`, body: body?.slice(0, 120) ?? "Sent an attachment", link: `/messages/${conversationId}` });
    }
  }
  return msg;
}

export async function markConversationRead(userId: string, conversationId: string) {
  const now = new Date();
  const r = await db.conversationMember.updateMany({ where: { conversationId, userId }, data: { lastReadAt: now } });
  if (r.count) {
    void publish(`conv:${conversationId}`, { type: "read", userId, at: now });
    void publish(`user:${userId}`, { type: "conversation_read", conversationId });
  }
}

export async function setBlocked(userId: string, conversationId: string, block: boolean) {
  const c = await getConversation(userId, conversationId);
  if (!c) throw new AppError("Conversation not found.", "NOT_FOUND");
  const target = c.asBuyer ? c.store?.ownerId : c.buyer?.id;
  if (!target) throw new AppError("Nothing to block.", "NOT_FOUND");
  if (block) await db.userBlock.upsert({ where: { blockerId_blockedId: { blockerId: userId, blockedId: target } }, create: { blockerId: userId, blockedId: target }, update: {} });
  else await db.userBlock.deleteMany({ where: { blockerId: userId, blockedId: target } });
}

/** Staff granted chat access after a conversation started aren't members yet: add them to all of the store's conversations. */
export async function syncStoreAgentMembership(storeId: string, userId: string) {
  await db.$executeRaw`
    INSERT INTO "ConversationMember" ("conversationId", "userId")
    SELECT c."id", ${userId} FROM "Conversation" c WHERE c."storeId" = ${storeId}
    ON CONFLICT DO NOTHING`;
}
