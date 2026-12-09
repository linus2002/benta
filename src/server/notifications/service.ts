import "server-only";
import { db, type DbOrTx } from "@/server/db";
import { publish } from "@/server/realtime";
import { flushPushSoon, pushConfigured } from "./push";
import type { NotificationType } from "@/generated/prisma/client";

export type NotifyInput = {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string;
  /** also queue an email (respecting user prefs) */
  email?: boolean;
  sms?: boolean;
};

/**
 * Central notification entry point: in-app row + realtime push + optional
 * outbound channels (queued in NotificationDelivery, dispatched by cron).
 * Pass a transaction client to make the notification part of a business tx;
 * realtime publish happens after (fire-and-forget).
 */
export async function notify(input: NotifyInput, client: DbOrTx = db) {
  const n = await client.notification.create({
    data: { userId: input.userId, type: input.type, title: input.title, body: input.body, link: input.link },
  });

  if (input.email || input.sms) {
    const user = await client.user.findUnique({
      where: { id: input.userId },
      select: { email: true, phone: true, profile: { select: { notifyEmail: true, notifySms: true } } },
    });
    if (user) {
      if (input.email && (user.profile?.notifyEmail ?? true))
        await client.notificationDelivery.create({ data: { channel: "EMAIL", to: user.email, subject: input.title, body: input.body } });
      if (input.sms && user.phone && user.profile?.notifySms)
        await client.notificationDelivery.create({ data: { channel: "SMS", to: user.phone, body: `${input.title}: ${input.body}`.slice(0, 300) } });
    }
  }

  // Web push to the user's devices (if they turned it on); sent right after the transaction commits.
  if (pushConfigured()) {
    const devices = await client.pushSubscription.count({ where: { userId: input.userId, user: { profile: { notifyPush: true } } } });
    if (devices > 0) {
      await client.notificationDelivery.create({ data: { channel: "PUSH", to: input.userId, subject: input.title, body: JSON.stringify({ body: input.body, link: input.link ?? null, tag: n.id }) } });
      flushPushSoon();
    }
  }

  void publish(`user:${input.userId}`, {
    type: "notification",
    notification: { id: n.id, title: n.title, body: n.body, link: n.link, notifType: n.type, createdAt: n.createdAt },
  });
  return n;
}

export async function notifyMany(inputs: NotifyInput[], client: DbOrTx = db) {
  for (const i of inputs) await notify(i, client);
}

export async function unreadCount(userId: string) {
  return db.notification.count({ where: { userId, readAt: null } });
}

export async function listNotifications(userId: string, opts: { page?: number; type?: NotificationType } = {}) {
  const take = 20;
  const page = Math.max(1, opts.page ?? 1);
  const where = { userId, ...(opts.type ? { type: opts.type } : {}) };
  const [items, total] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take, skip: (page - 1) * take }),
    db.notification.count({ where }),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / take)) };
}

export async function markRead(userId: string, ids?: string[]) {
  await db.notification.updateMany({
    where: { userId, readAt: null, ...(ids ? { id: { in: ids } } : {}) },
    data: { readAt: new Date() },
  });
  void publish(`user:${userId}`, { type: "notifications_read" });
}
