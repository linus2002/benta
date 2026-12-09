import { z } from "zod";
import { captureError } from "@/server/monitoring/errors";
import { getCurrentUser } from "@/server/auth/session";
import { rateLimit } from "@/server/rate-limit";

/** Browser error reports (see components/monitoring). Untrusted input: same-origin only, size- and rate-limited. */
const report = z.object({
  name: z.string().max(120).default("Error"),
  message: z.string().max(1000),
  stack: z.string().max(6000).optional(),
  path: z.string().max(300).optional(),
  digest: z.string().max(100).optional(),
  kind: z.string().max(40).optional(),
});

export async function POST(req: Request) {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return new Response(null, { status: 403 });
  const raw = await req.text();
  if (raw.length > 16 * 1024) return new Response(null, { status: 413 });
  try {
    await rateLimit("client-errors", null, 30, 600);
  } catch {
    return new Response(null, { status: 429 });
  }
  let parsed;
  try {
    parsed = report.safeParse(JSON.parse(raw));
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!parsed.success) return new Response(null, { status: 400 });
  const v = parsed.data;
  const user = await getCurrentUser().catch(() => null);
  const err = Object.assign(new Error(v.message), { name: v.name, stack: v.stack });
  await captureError(err, { source: "client", path: v.path ?? null, userId: user?.id ?? null, extra: { kind: v.kind ?? "boundary", digest: v.digest ?? null, userAgent: req.headers.get("user-agent")?.slice(0, 200) ?? null } });
  return new Response(null, { status: 204 });
}
