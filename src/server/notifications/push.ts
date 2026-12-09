import "server-only";
import webpush from "web-push";
import { db } from "@/server/db";
import { site } from "@/config/site";

/**
 * Web Push (VAPID). Notifications are queued as NotificationDelivery rows (channel PUSH,
 * `to` = userId) inside the same transaction as the in-app notification, then sent a
 * moment later by `flushPushSoon()` (and by the `dispatch-notifications` cron as a backstop).
 */
export const pushConfigured = () => !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && !!process.env.VAPID_PRIVATE_KEY;

let configured = false;
function ensureVapid() {
  if (configured) return;
  webpush.setVapidDetails(`mailto:${site.supportEmail}`, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  configured = true;
}

export type PushPayload = { title: string; body: string; link?: string | null; tag?: string };

/** Sends to every device of the user. Dead subscriptions (404/410) are removed. Returns devices reached. */
export async function sendPushToUser(userId: string, payload: PushPayload) {
  if (!pushConfigured()) return 0;
  ensureVapid();
  const subs = await db.pushSubscription.findMany({ where: { userId } });
  let delivered = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600, urgency: "normal" });
      delivered++;
      await db.pushSubscription.update({ where: { id: s.id }, data: { lastUsedAt: new Date(), failures: 0 } });
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410 || s.failures >= 4) await db.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
      else await db.pushSubscription.update({ where: { id: s.id }, data: { failures: { increment: 1 } } });
    }
  }
  return delivered;
}

export async function dispatchPendingPush(limit = 100) {
  const pending = await db.notificationDelivery.findMany({ where: { channel: "PUSH", status: "PENDING", attempts: { lt: 3 } }, orderBy: { createdAt: "asc" }, take: limit });
  let sent = 0;
  for (const d of pending) {
    // Claim the row so concurrent flushes don't double-send.
    const { count } = await db.notificationDelivery.updateMany({ where: { id: d.id, status: "PENDING" }, data: { status: "SENDING", attempts: { increment: 1 } } });
    if (!count) continue;
    try {
      const payload = JSON.parse(d.body) as PushPayload;
      await sendPushToUser(d.to, { ...payload, title: d.subject ?? site.name });
      await db.notificationDelivery.update({ where: { id: d.id }, data: { status: "SENT", sentAt: new Date() } });
      sent++;
    } catch (e) {
      await db.notificationDelivery.update({ where: { id: d.id }, data: { status: d.attempts + 1 >= 3 ? "FAILED" : "PENDING", error: String(e).slice(0, 500) } });
    }
  }
  return { sent, pending: pending.length };
}

let timer: ReturnType<typeof setTimeout> | null = null;
/** Debounced flush shortly after the surrounding transaction commits. */
export function flushPushSoon() {
  if (timer || !pushConfigured()) return;
  timer = setTimeout(() => {
    timer = null;
    void dispatchPendingPush().catch((e) => console.error("[push] flush failed", e));
  }, 1500);
  timer.unref?.();
}

export async function saveSubscription(userId: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }, userAgent: string | null) {
  await db.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: { userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent },
    update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent, failures: 0 },
  });
}

export async function removeSubscription(userId: string, endpoint: string) {
  await db.pushSubscription.deleteMany({ where: { userId, endpoint } });
}
