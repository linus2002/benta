import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { presenceJoin, publish, subscribe } from "@/server/realtime";


/**
 * Server-Sent Events stream.
 *   /api/realtime                      → user:<me>
 *   /api/realtime?conv=<id>            → + conv:<id> (must be a member)
 *   /api/realtime?live=<id>            → + live:<id> (public; counts as a viewer)
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const user = await getCurrentUser();
  const channels: string[] = [];
  const cleanups: (() => void)[] = [];

  if (user) channels.push(`user:${user.id}`);

  const conv = url.searchParams.get("conv");
  if (conv) {
    if (!user) return new Response("Unauthorized", { status: 401 });
    const member = await db.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: conv, userId: user.id } } });
    if (!member) return new Response("Forbidden", { status: 403 });
    channels.push(`conv:${conv}`);
  }

  const live = url.searchParams.get("live");
  if (live) {
    const stream = await db.livestream.findUnique({ where: { id: live }, select: { id: true, status: true } });
    if (!stream) return new Response("Not found", { status: 404 });
    channels.push(`live:${live}`);
  }

  if (channels.length === 0) return new Response("Unauthorized", { status: 401 });

  const encoder = new TextEncoder();
  let closed = false;
  const body = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };
      cleanups.push(await subscribe(channels, (channel, e) => send("message", { channel, ...e })));
      if (user) cleanups.push(presenceJoin(`user:${user.id}`));
      if (live) {
        cleanups.push(presenceJoin(`live:${live}`));
        // Viewer count is tracked in the DB so it is correct across instances.
        await db.livestream.update({ where: { id: live }, data: { viewerCount: { increment: 1 } } });
        const v = await db.livestream.findUnique({ where: { id: live }, select: { viewerCount: true, peakViewers: true } });
        if (v && v.viewerCount > v.peakViewers) await db.livestream.update({ where: { id: live }, data: { peakViewers: v.viewerCount } });
        void publish(`live:${live}`, { type: "viewers", count: v?.viewerCount ?? 0 });
        cleanups.push(() => {
          void db.livestream
            .update({ where: { id: live }, data: { viewerCount: { decrement: 1 } } })
            .then((r) => publish(`live:${live}`, { type: "viewers", count: Math.max(0, r.viewerCount) }))
            .catch(() => {});
        });
      }
      send("ready", { channels });
      const ping = setInterval(() => send("ping", Date.now()), 25_000);
      cleanups.push(() => clearInterval(ping));
    },
    cancel() {
      closed = true;
      cleanups.forEach((c) => c());
    },
  });

  req.signal.addEventListener("abort", () => {
    if (!closed) {
      closed = true;
      cleanups.forEach((c) => c());
    }
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
