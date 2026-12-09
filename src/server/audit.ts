import "server-only";
import { headers } from "next/headers";
import type { DbOrTx } from "@/server/db";
import { db } from "@/server/db";
import { clientIp } from "@/server/auth/session";
import type { Prisma } from "@/generated/prisma/client";

export async function audit(
  entry: { actorId: string | null; action: string; entityType: string; entityId?: string | null; metadata?: Prisma.InputJsonValue },
  client: DbOrTx = db,
) {
  let ip: string | null = null;
  try {
    ip = clientIp(await headers());
  } catch {
    /* outside request scope (cron/seed) */
  }
  await client.auditLog.create({
    data: {
      actorId: entry.actorId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      metadata: entry.metadata ?? {},
      ip,
    },
  });
}
