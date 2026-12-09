import "server-only";
import { headers } from "next/headers";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { clientIp } from "@/server/auth/session";

/**
 * Fixed-window limiter backed by Postgres (works across instances).
 * Single upsert statement → atomic.
 */
export async function rateLimit(bucket: string, identity: string | null, limit: number, windowSec: number) {
  const id = identity ?? clientIp(await headers()) ?? "anon";
  const key = `${bucket}:${id}`;
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt")
    VALUES (${key}, 1, now() + make_interval(secs => ${windowSec}))
    ON CONFLICT ("key") DO UPDATE SET
      "count"   = CASE WHEN "RateLimit"."resetAt" < now() THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" < now() THEN now() + make_interval(secs => ${windowSec}) ELSE "RateLimit"."resetAt" END
    RETURNING "count"`;
  if ((rows[0]?.count ?? 0) > limit) {
    throw new AppError("Too many attempts. Please wait a moment and try again.", "RATE_LIMITED");
  }
}
