import "server-only";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { getCurrentUser, type SessionUser } from "./session";
import type { AdminPermission, StorePermission } from "@/config/site";
import type { UserRole } from "@/generated/prisma/client";

/** For pages: redirect to login when signed out. */
export async function requireUserPage(next?: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  return user;
}

/** For services/actions: throws. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new AppError("Please sign in to continue.", "UNAUTHENTICATED");
  return user;
}

export async function requireRole(role: UserRole): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.roles.includes(role)) throw new AppError("You don't have access to this area.", "FORBIDDEN");
  return user;
}

export function hasAdminPermission(user: SessionUser, perm: AdminPermission) {
  return user.roles.includes("ADMIN") && (user.adminPermissions.includes("*") || user.adminPermissions.includes(perm));
}

export async function requireAdmin(perm: AdminPermission): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasAdminPermission(user, perm)) throw new AppError("Missing admin permission: " + perm, "FORBIDDEN");
  return user;
}

export async function requireAdminPage(perm: AdminPermission) {
  const user = await requireUserPage("/admin");
  if (!hasAdminPermission(user, perm)) redirect("/admin/forbidden");
  return user;
}

// ── Seller store context ───────────────────────────────────────────

export const STORE_COOKIE = "plk_store";

export type StoreContext = {
  user: SessionUser;
  store: { id: string; name: string; slug: string; status: string; logoUrl: string | null };
  isOwner: boolean;
  permissions: StorePermission[] | ["*"];
};

/** Stores the user may act for (owned or staff). */
export const getAccessibleStores = cache(async (userId: string) => {
  const [owned, staff] = await Promise.all([
    db.store.findMany({ where: { ownerId: userId }, select: { id: true, name: true, slug: true, status: true, logoUrl: true }, orderBy: { createdAt: "asc" } }),
    db.storeStaff.findMany({ where: { userId }, include: { store: { select: { id: true, name: true, slug: true, status: true, logoUrl: true } } } }),
  ]);
  return [
    ...owned.map((s) => ({ ...s, isOwner: true, permissions: ["*"] as string[] })),
    ...staff.map((s) => ({ ...s.store, isOwner: false, permissions: s.permissions })),
  ];
});

export const getStoreContext = cache(async (): Promise<StoreContext | null> => {
  const user = await getCurrentUser();
  if (!user) return null;
  const stores = await getAccessibleStores(user.id);
  if (stores.length === 0) return null;
  const preferred = (await cookies()).get(STORE_COOKIE)?.value;
  const s = stores.find((x) => x.id === preferred) ?? stores[0];
  return {
    user,
    store: { id: s.id, name: s.name, slug: s.slug, status: s.status, logoUrl: s.logoUrl },
    isOwner: s.isOwner,
    permissions: s.permissions as StoreContext["permissions"],
  };
});

export function storeCan(ctx: StoreContext, perm: StorePermission) {
  return ctx.isOwner || (ctx.permissions as string[]).includes("*") || (ctx.permissions as string[]).includes(perm);
}

/** For seller services/actions. Throws unless the user may act for the active store with `perm`. */
export async function requireStore(perm: StorePermission, opts?: { allowPending?: boolean }): Promise<StoreContext> {
  await requireUser();
  const ctx = await getStoreContext();
  if (!ctx) throw new AppError("You don't have a store yet.", "FORBIDDEN");
  if (!storeCan(ctx, perm)) throw new AppError("Your staff role doesn't allow this.", "FORBIDDEN");
  if (!opts?.allowPending && ctx.store.status === "SUSPENDED") throw new AppError("This store is suspended.", "FORBIDDEN");
  return ctx;
}
