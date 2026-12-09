import { MIME_BY_EXT, readLocalFile } from "@/lib/integrations/storage";
import { getCurrentUser } from "@/server/auth/session";
import { hasAdminPermission } from "@/server/auth/guards";

/**
 * Serves files from the local storage driver (dev / single-node). With S3 this route is unused
 * for public media; private folders must live in a private bucket served via presigned URLs.
 *
 * Private folders: `docs/<uploaderId>/…` (IDs, permits, licences) are only readable by the
 * uploader and by admins who verify sellers/riders.
 */
const PRIVATE = ["docs/"];

export async function GET(_req: Request, ctx: RouteContext<"/files/[...key]">) {
  const { key } = await ctx.params;
  const k = key.join("/");
  if (k.includes("..")) return new Response("Not found", { status: 404 });

  const isPrivate = PRIVATE.some((p) => k.startsWith(p));
  if (isPrivate) {
    const user = await getCurrentUser();
    const owner = k.split("/")[1];
    const allowed = !!user && (user.id === owner || hasAdminPermission(user, "sellers.manage") || hasAdminPermission(user, "couriers.manage"));
    if (!allowed) return new Response("Not found", { status: 404 });
  }

  const data = await readLocalFile(k);
  if (!data) return new Response("Not found", { status: 404 });
  const ext = k.split(".").pop() ?? "";
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": MIME_BY_EXT[ext] ?? "application/octet-stream",
      "Cache-Control": isPrivate ? "private, no-store" : "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
