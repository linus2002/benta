import "server-only";
import { EventEmitter } from "node:events";
import { Client } from "pg";
import { db } from "@/server/db";

/**
 * Realtime fan-out. Publishers call `publish(channel, event)`; it is sent through
 * Postgres NOTIFY so every app instance receives it, then delivered to local SSE
 * subscribers. Channels:
 *   user:<userId>        notifications, unread counts, conversation updates
 *   conv:<conversationId> chat messages, typing, read receipts
 *   live:<livestreamId>  live comments, viewer counts, pinned products
 */
const PG_CHANNEL = "palengke_rt";

export type RealtimeEvent = { type: string; [k: string]: unknown };

type Hub = { emitter: EventEmitter; listener?: Promise<Client>; presence: Map<string, number> };
const g = globalThis as unknown as { __rtHub?: Hub };
const hub: Hub = (g.__rtHub ??= { emitter: new EventEmitter().setMaxListeners(0), presence: new Map() });

function ensureListener() {
  hub.listener ??= (async () => {
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    client.on("notification", (msg) => {
      if (!msg.payload) return;
      try {
        const { c, e } = JSON.parse(msg.payload) as { c: string; e: RealtimeEvent };
        hub.emitter.emit(c, e);
      } catch {
        /* ignore malformed */
      }
    });
    client.on("error", (err) => {
      console.error("[realtime] listener error, reconnecting", err.message);
      hub.listener = undefined;
      setTimeout(ensureListener, 2000);
    });
    await client.connect();
    await client.query(`LISTEN ${PG_CHANNEL}`);
    return client;
  })();
  return hub.listener;
}

export async function publish(channel: string, event: RealtimeEvent) {
  const payload = JSON.stringify({ c: channel, e: event });
  if (payload.length > 7900) {
    // NOTIFY payload limit is 8000 bytes: send a "refetch" hint instead.
    return publish(channel, { type: event.type, refetch: true });
  }
  try {
    await db.$executeRaw`SELECT pg_notify(${PG_CHANNEL}, ${payload})`;
  } catch (e) {
    console.error("[realtime] publish failed", e);
  }
}

export async function subscribe(channels: string[], onEvent: (channel: string, e: RealtimeEvent) => void) {
  await ensureListener();
  const handlers = channels.map((c) => {
    const h = (e: RealtimeEvent) => onEvent(c, e);
    hub.emitter.on(c, h);
    return [c, h] as const;
  });
  return () => handlers.forEach(([c, h]) => hub.emitter.off(c, h));
}

/** Per-instance presence counter (online status / live viewers). */
export function presenceJoin(key: string) {
  hub.presence.set(key, (hub.presence.get(key) ?? 0) + 1);
  return () => {
    const n = (hub.presence.get(key) ?? 1) - 1;
    if (n <= 0) hub.presence.delete(key);
    else hub.presence.set(key, n);
  };
}
export const presenceCount = (key: string) => hub.presence.get(key) ?? 0;
