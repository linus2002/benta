import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications/service";
import { ALL_ADMIN_PERMISSIONS } from "@/config/site";
import type { Prisma, StoreStatus, UserRole, UserStatus } from "@/generated/prisma/client";

const PAGE = 25;
const paged = (total: number, page: number) => ({ page, pages: Math.max(1, Math.ceil(total / PAGE)), total });

// ── Users ──────────────────────────────────────────────────────────

export async function listUsers(opts: { q?: string; role?: UserRole; status?: UserStatus; page?: number }) {
  const page = Math.max(1, opts.page ?? 1);
  const where: Prisma.UserWhereInput = {
    ...(opts.q ? { OR: [{ email: { contains: opts.q, mode: "insensitive" } }, { name: { contains: opts.q, mode: "insensitive" } }, { phone: { contains: opts.q } }] } : {}),
    ...(opts.role ? { roles: { has: opts.role } } : {}),
    ...(opts.status ? { status: opts.status } : {}),
  };
  const [items, total] = await Promise.all([
    db.user.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE, skip: (page - 1) * PAGE, select: { id: true, name: true, email: true, phone: true, roles: true, status: true, isDemo: true, createdAt: true, lastSeenAt: true, _count: { select: { orders: true } } } }),
    db.user.count({ where }),
  ]);
  return { items, ...paged(total, page) };
}

export async function getUserAdmin(id: string) {
  return db.user.findUnique({
    where: { id },
    select: {
      id: true, name: true, email: true, phone: true, roles: true, status: true, isDemo: true, createdAt: true, lastSeenAt: true, emailVerified: true,
      adminMembership: { include: { role: { select: { name: true } } } },
      riderProfile: { select: { isApproved: true, serviceArea: true } },
      ownedStores: { select: { id: true, name: true, status: true } },
      orders: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, number: true, status: true, total: true, createdAt: true } },
      _count: { select: { orders: true, reviews: true, reportsFiled: true, disputesOpened: true } },
    },
  });
}

export async function setUserStatus(actorId: string, userId: string, status: UserStatus, reason: string) {
  if (actorId === userId) throw new AppError("You can't change your own account status.", "FORBIDDEN");
  const u = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { roles: true, adminMembership: { select: { role: { select: { permissions: true } } } } } });
  if (u.adminMembership?.role.permissions.includes("*")) throw new AppError("Super-admins can't be suspended here.", "FORBIDDEN");
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { status } });
    if (status !== "ACTIVE") {
      await tx.session.deleteMany({ where: { userId } }); // sign out everywhere
      await tx.riderProfile.updateMany({ where: { userId }, data: { isOnline: false } });
    }
    await audit({ actorId, action: `user.${status.toLowerCase()}`, entityType: "User", entityId: userId, metadata: { reason } }, tx);
  });
  if (status === "ACTIVE") await notify({ userId, type: "SYSTEM", title: "Your account was reinstated", body: reason || "You can use the marketplace again.", link: "/" });
}

// ── Stores (seller verification) ───────────────────────────────────

export async function listStoresAdmin(opts: { status?: StoreStatus; q?: string; page?: number }) {
  const page = Math.max(1, opts.page ?? 1);
  const where: Prisma.StoreWhereInput = {
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.q ? { OR: [{ name: { contains: opts.q, mode: "insensitive" } }, { slug: { contains: opts.q, mode: "insensitive" } }, { owner: { email: { contains: opts.q, mode: "insensitive" } } }] } : {}),
  };
  const [items, total, counts] = await Promise.all([
    db.store.findMany({ where, orderBy: { createdAt: opts.status === "PENDING" ? "asc" : "desc" }, take: PAGE, skip: (page - 1) * PAGE, include: { owner: { select: { name: true, email: true } }, _count: { select: { products: true, orders: true, storeDocs: true } } } }),
    db.store.count({ where }),
    db.store.groupBy({ by: ["status"], _count: true }),
  ]);
  return { items, counts: Object.fromEntries(counts.map((c) => [c.status, c._count])) as Record<string, number>, ...paged(total, page) };
}

export async function getStoreAdmin(id: string) {
  return db.store.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, name: true, email: true, phone: true, createdAt: true } },
      storeDocs: { orderBy: { createdAt: "asc" } },
      staff: { include: { user: { select: { name: true, email: true } } } },
      _count: { select: { products: true, orders: true, followers: true } },
    },
  });
}

export type StoreDecision = "approve" | "reject" | "suspend" | "reinstate";

export async function reviewStore(actorId: string, storeId: string, decision: StoreDecision, reason: string) {
  const s = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { status: true, ownerId: true, name: true } });
  const from: Record<StoreDecision, StoreStatus[]> = { approve: ["PENDING", "REJECTED"], reject: ["PENDING"], suspend: ["ACTIVE"], reinstate: ["SUSPENDED"] };
  if (!from[decision].includes(s.status)) throw new AppError(`Can't ${decision} a ${s.status.toLowerCase()} store.`, "CONFLICT");
  if ((decision === "reject" || decision === "suspend") && reason.trim().length < 5) throw new AppError("Give the seller a reason.", "VALIDATION", { reason: ["Required"] });
  const to: StoreStatus = decision === "approve" || decision === "reinstate" ? "ACTIVE" : decision === "reject" ? "REJECTED" : "SUSPENDED";
  await db.$transaction(async (tx) => {
    await tx.store.update({ where: { id: storeId }, data: { status: to, suspendedReason: to === "ACTIVE" ? null : reason, ...(decision === "approve" ? { verifiedAt: new Date() } : {}) } });
    if (decision === "approve") {
      const owner = await tx.user.findUniqueOrThrow({ where: { id: s.ownerId }, select: { roles: true } });
      if (!owner.roles.includes("SELLER")) await tx.user.update({ where: { id: s.ownerId }, data: { roles: { push: "SELLER" } } });
    }
    await audit({ actorId, action: `store.${decision}`, entityType: "Store", entityId: storeId, metadata: { reason } }, tx);
  });
  const msg: Record<StoreDecision, [string, string]> = {
    approve: [`${s.name} is approved 🎉`, "Your store is live. Publish products from the Seller Center."],
    reject: [`${s.name} was not approved`, reason],
    suspend: [`${s.name} was suspended`, reason],
    reinstate: [`${s.name} was reinstated`, reason || "Your listings are visible again."],
  };
  await notify({ userId: s.ownerId, type: "SYSTEM", title: msg[decision][0], body: msg[decision][1], link: "/seller", email: true });
}

export async function setStoreFlags(actorId: string, storeId: string, data: { isOfficial: boolean; commissionBps: number | null }) {
  if (data.commissionBps != null && (data.commissionBps < 0 || data.commissionBps > 5000)) throw new AppError("Commission must be 0–50%.", "VALIDATION", { commission: ["0–50%"] });
  await db.store.update({ where: { id: storeId }, data });
  await audit({ actorId, action: "store.flags", entityType: "Store", entityId: storeId, metadata: data });
}

// ── Riders ─────────────────────────────────────────────────────────

export async function listRidersAdmin(tab: "pending" | "approved") {
  return db.riderProfile.findMany({
    where: { isApproved: tab === "approved" },
    orderBy: { createdAt: tab === "pending" ? "asc" : "desc" },
    take: 100,
    include: { user: { select: { id: true, name: true, email: true, phone: true, status: true } }, _count: { select: { assignments: { where: { status: "COMPLETED" } } } } },
  });
}

export async function reviewRider(actorId: string, userId: string, decision: "approve" | "reject" | "suspend", reason: string) {
  const p = await db.riderProfile.findUnique({ where: { userId }, include: { user: { select: { roles: true } } } });
  if (!p) throw new AppError("Rider application not found.", "NOT_FOUND");
  if (decision !== "approve" && reason.trim().length < 5) throw new AppError("Give a reason.", "VALIDATION", { reason: ["Required"] });
  await db.$transaction(async (tx) => {
    if (decision === "approve") {
      if (p.isApproved) throw new AppError("Already approved.", "CONFLICT");
      await tx.riderProfile.update({ where: { userId }, data: { isApproved: true } });
      if (!p.user.roles.includes("RIDER")) await tx.user.update({ where: { id: userId }, data: { roles: { push: "RIDER" } } });
    } else if (decision === "reject") {
      if (p.isApproved) throw new AppError("Use suspend for approved riders.", "CONFLICT");
      await tx.riderProfile.delete({ where: { userId } }); // lets them re-apply with corrected documents
    } else {
      const active = await tx.deliveryAssignment.count({ where: { riderId: userId, status: "ACCEPTED" } });
      if (active) throw new AppError(`Rider has ${active} active deliveries; reassign or wait until they're done.`, "CONFLICT");
      await tx.riderProfile.update({ where: { userId }, data: { isApproved: false, isOnline: false } });
      await tx.deliveryAssignment.updateMany({ where: { riderId: userId, status: "OFFERED" }, data: { status: "CANCELLED" } });
      await tx.user.update({ where: { id: userId }, data: { roles: p.user.roles.filter((r) => r !== "RIDER") } });
    }
    await audit({ actorId, action: `rider.${decision}`, entityType: "RiderProfile", entityId: userId, metadata: { reason } }, tx);
  });
  const msg = { approve: ["You're approved to deliver 🛵", "Open the Rider app and go online to start receiving deliveries.", "/rider"], reject: ["Rider application not approved", `${reason} You can submit a new application.`, "/account/ride"], suspend: ["Rider account suspended", reason, "/account/ride"] }[decision];
  await notify({ userId, type: "SYSTEM", title: msg[0], body: msg[1], link: msg[2], email: true });
}

// ── Admin roles & memberships ──────────────────────────────────────

export async function listRoles() {
  return db.adminRole.findMany({ orderBy: { createdAt: "asc" }, include: { members: { include: { user: { select: { id: true, name: true, email: true } } } } } });
}

export async function saveRole(actorId: string, input: { id?: string; name: string; description?: string; permissions: string[] }) {
  const perms = input.permissions.includes("*") ? ["*"] : input.permissions.filter((p) => (ALL_ADMIN_PERMISSIONS as string[]).includes(p));
  if (!perms.length) throw new AppError("Pick at least one permission.", "VALIDATION", { permissions: ["Required"] });
  if (input.id) {
    const r = await db.adminRole.findUniqueOrThrow({ where: { id: input.id } });
    if (r.permissions.includes("*") && !perms.includes("*")) throw new AppError("The super-admin role can't lose full access.", "FORBIDDEN");
  }
  const clash = await db.adminRole.findFirst({ where: { name: { equals: input.name, mode: "insensitive" }, ...(input.id ? { id: { not: input.id } } : {}) } });
  if (clash) throw new AppError("A role with that name exists.", "VALIDATION", { name: ["Taken"] });
  const role = input.id
    ? await db.adminRole.update({ where: { id: input.id }, data: { name: input.name, description: input.description || null, permissions: perms } })
    : await db.adminRole.create({ data: { name: input.name, description: input.description || null, permissions: perms } });
  await audit({ actorId, action: input.id ? "admin.role.update" : "admin.role.create", entityType: "AdminRole", entityId: role.id, metadata: { permissions: perms } });
  return role;
}

export async function deleteRole(actorId: string, id: string) {
  const r = await db.adminRole.findUniqueOrThrow({ where: { id }, include: { _count: { select: { members: true } } } });
  if (r.permissions.includes("*")) throw new AppError("The super-admin role can't be deleted.", "FORBIDDEN");
  if (r._count.members) throw new AppError("Move this role's members to another role first.", "CONFLICT");
  await db.adminRole.delete({ where: { id } });
  await audit({ actorId, action: "admin.role.delete", entityType: "AdminRole", entityId: id, metadata: { name: r.name } });
}

export async function setAdminMembership(actorId: string, email: string, roleId: string) {
  const u = await db.user.findUnique({ where: { email: email.toLowerCase() }, select: { id: true, roles: true, status: true } });
  if (!u) throw new AppError("No account with that email.", "VALIDATION", { email: ["Not found"] });
  if (u.status !== "ACTIVE") throw new AppError("That account isn't active.", "VALIDATION", { email: ["Inactive"] });
  if (u.id === actorId) throw new AppError("You can't change your own admin role.", "FORBIDDEN");
  await db.adminRole.findUniqueOrThrow({ where: { id: roleId } });
  await db.$transaction(async (tx) => {
    await tx.adminMembership.upsert({ where: { userId: u.id }, create: { userId: u.id, roleId }, update: { roleId } });
    if (!u.roles.includes("ADMIN")) await tx.user.update({ where: { id: u.id }, data: { roles: { push: "ADMIN" } } });
    await audit({ actorId, action: "admin.member.set", entityType: "User", entityId: u.id, metadata: { roleId } }, tx);
  });
}

export async function removeAdmin(actorId: string, userId: string) {
  if (userId === actorId) throw new AppError("You can't remove yourself.", "FORBIDDEN");
  const m = await db.adminMembership.findUnique({ where: { userId }, include: { role: true, user: { select: { roles: true } } } });
  if (!m) throw new AppError("Not an admin.", "NOT_FOUND");
  if (m.role.permissions.includes("*") && (await db.adminMembership.count({ where: { role: { permissions: { has: "*" } } } })) <= 1) throw new AppError("Keep at least one super-admin.", "CONFLICT");
  await db.$transaction(async (tx) => {
    await tx.adminMembership.delete({ where: { userId } });
    await tx.user.update({ where: { id: userId }, data: { roles: m.user.roles.filter((r) => r !== "ADMIN") } });
    await tx.session.deleteMany({ where: { userId } }); // drop cached admin permissions
    await audit({ actorId, action: "admin.member.remove", entityType: "User", entityId: userId }, tx);
  });
}
