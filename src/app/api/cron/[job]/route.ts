import { timingSafeEqual } from "node:crypto";
import { JOBS } from "@/server/jobs";
import { captureError } from "@/server/monitoring/errors";

/**
 * Scheduled jobs. Call with `Authorization: Bearer $CRON_SECRET`, e.g. from Vercel Cron,
 * GitHub Actions or system cron. Suggested schedule:
 *   release-reservations, dispatch-notifications, courier-sync: every 5 min
 *   group-buys, price-watch: every 15 min
 *   auto-complete, low-stock, abandoned-carts, retry-refunds, cleanup: hourly
 */
function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

async function run(req: Request, ctx: RouteContext<"/api/cron/[job]">) {
  if (!authorized(req)) return new Response("Unauthorized", { status: 401 });
  const { job } = await ctx.params;
  if (job === "all") {
    const results: Record<string, unknown> = {};
    for (const [name, fn] of Object.entries(JOBS)) {
      results[name] = await fn().catch(async (e) => {
        await captureError(e, { source: "job", path: `/api/cron/${name}` });
        return { error: String(e) };
      });
    }
    return Response.json(results);
  }
  const fn = JOBS[job];
  if (!fn) return new Response("Unknown job", { status: 404 });
  const started = Date.now();
  try {
    const result = await fn();
    return Response.json({ job, ms: Date.now() - started, result });
  } catch (e) {
    await captureError(e, { source: "job", path: `/api/cron/${job}` });
    return Response.json({ job, error: "Job failed; see Admin → Errors" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
