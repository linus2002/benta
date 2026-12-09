import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/server/db";
import { notify } from "@/server/notifications/service";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Built-in error monitoring: errors are grouped by fingerprint (same type, same
 * message shape, same code location), counted, and shown in Admin → Errors.
 * A new error, or one that comes back after being resolved, alerts admins
 * (in-app, and ALERT_WEBHOOK_URL if set, e.g. a Slack/Discord incoming webhook).
 * Capturing never throws: monitoring must not take the site down with it.
 */
export type ErrorSource = "server" | "client" | "action" | "job";
export type ErrorContext = { source: ErrorSource; path?: string | null; method?: string; userId?: string | null; digest?: string; extra?: Record<string, unknown> };

const ALERT_COOLDOWN_MS = 60 * 60_000;

/** Strips ids, numbers, URLs and quoted values so "Order abc123 not found" groups with "Order def456 not found". */
export function normalizeMessage(msg: string) {
  return msg
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<uuid>")
    .replace(/\bc[a-z0-9]{20,30}\b/g, "<id>")
    .replace(/(["'`]).{0,200}?\1/g, "<str>")
    .replace(/\d+/g, "<n>")
    .slice(0, 300);
}

/** First stack frame from our own code (falls back to the first frame). */
export function topFrame(stack?: string | null) {
  const frames = (stack ?? "").split("\n").filter((l) => /^\s+at /.test(l));
  const own = frames.find((l) => !/node_modules|node:internal|\(native\)/.test(l)) ?? frames[0] ?? "";
  // Drop line:column so a small edit above the throw doesn't split the group.
  return own.trim().replace(/:\d+:\d+\)?$/, "").replace(/\?[^)\s]*/, "");
}

export function fingerprint(source: string, name: string, message: string, stack?: string | null) {
  return createHash("sha1").update([source, name, normalizeMessage(message), topFrame(stack)].join("\n")).digest("hex");
}

function describe(err: unknown) {
  if (err instanceof Error) return { name: err.name || "Error", message: err.message || String(err), stack: err.stack ?? null };
  if (typeof err === "object" && err && "message" in err) return { name: String((err as { name?: unknown }).name ?? "Error"), message: String((err as { message: unknown }).message), stack: null };
  return { name: "Error", message: String(err), stack: null };
}

export async function captureError(err: unknown, ctx: ErrorContext) {
  try {
    const d = describe(err);
    const fp = fingerprint(ctx.source, d.name, d.message, d.stack);
    const sample = { path: ctx.path ?? null, method: ctx.method ?? null, digest: ctx.digest ?? null, userId: ctx.userId ?? null, at: new Date().toISOString(), ...(ctx.extra ?? {}) } as Prisma.InputJsonValue;
    const existing = await db.errorGroup.findUnique({ where: { fingerprint: fp }, select: { id: true, status: true, usersHit: true, alertedAt: true } });

    if (!existing) {
      const g = await db.errorGroup.create({
        data: { fingerprint: fp, source: ctx.source, name: d.name.slice(0, 120), message: d.message.slice(0, 2000), stack: d.stack?.slice(0, 8000), path: ctx.path?.slice(0, 300), lastContext: sample, usersHit: ctx.userId ? [ctx.userId] : [], alertedAt: new Date() },
      }).catch(() => null); // lost a create race: the other request recorded it
      if (g) await alert(g.id, `New ${ctx.source} error`, d, ctx);
      return;
    }
    if (existing.status === "IGNORED") {
      await db.errorGroup.update({ where: { id: existing.id }, data: { count: { increment: 1 }, lastSeen: new Date() } });
      return;
    }
    const regression = existing.status === "RESOLVED";
    const users = ctx.userId && !existing.usersHit.includes(ctx.userId) && existing.usersHit.length < 100 ? [...existing.usersHit, ctx.userId] : undefined;
    const shouldAlert = regression && (!existing.alertedAt || Date.now() - existing.alertedAt.getTime() > ALERT_COOLDOWN_MS);
    await db.errorGroup.update({
      where: { id: existing.id },
      data: {
        count: { increment: 1 }, lastSeen: new Date(), lastContext: sample, stack: d.stack?.slice(0, 8000) ?? undefined,
        ...(users ? { usersHit: users } : {}),
        ...(regression ? { status: "OPEN", resolvedAt: null } : {}),
        ...(shouldAlert ? { alertedAt: new Date() } : {}),
      },
    });
    if (shouldAlert) await alert(existing.id, `Resolved ${ctx.source} error is back`, d, ctx);
  } catch (e) {
    console.error("[monitoring] failed to record error", e, "original:", err);
  }
}

async function alert(groupId: string, title: string, d: { name: string; message: string }, ctx: ErrorContext) {
  const body = `${d.name}: ${d.message.slice(0, 160)}${ctx.path ? ` (${ctx.path})` : ""}`;
  const admins = await db.user.findMany({ where: { status: "ACTIVE", adminMembership: { role: { permissions: { hasSome: ["*", "settings.manage"] } } } }, select: { id: true }, take: 10 });
  for (const a of admins) await notify({ userId: a.id, type: "SYSTEM", title, body, link: `/admin/errors/${groupId}` });
  const hook = process.env.ALERT_WEBHOOK_URL;
  if (hook) {
    const url = `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/admin/errors/${groupId}`;
    await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: `🚨 ${title}: ${body}\n${url}`, content: `🚨 ${title}: ${body}\n${url}` }) }).catch(() => {});
  }
}

// ── Admin ──────────────────────────────────────────────────────────

export async function listErrors(opts: { status: "OPEN" | "RESOLVED" | "IGNORED"; page?: number }) {
  const take = 25;
  const page = Math.max(1, opts.page ?? 1);
  const where = { status: opts.status };
  const [items, total, last24h] = await Promise.all([
    db.errorGroup.findMany({ where, orderBy: { lastSeen: "desc" }, take, skip: (page - 1) * take, select: { id: true, source: true, name: true, message: true, path: true, count: true, usersHit: true, firstSeen: true, lastSeen: true, status: true } }),
    db.errorGroup.count({ where }),
    db.errorGroup.count({ where: { status: "OPEN", lastSeen: { gt: new Date(Date.now() - 86400_000) } } }),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / take)), last24h };
}

export const getError = (id: string) => db.errorGroup.findUnique({ where: { id } });
export const openErrorCount = () => db.errorGroup.count({ where: { status: "OPEN", lastSeen: { gt: new Date(Date.now() - 7 * 86400_000) } } });

export async function setErrorStatus(id: string, status: "OPEN" | "RESOLVED" | "IGNORED") {
  await db.errorGroup.update({ where: { id }, data: { status, resolvedAt: status === "RESOLVED" ? new Date() : null } });
}
