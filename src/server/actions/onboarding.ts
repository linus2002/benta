"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/server/db";
import { action, AppError, parse } from "@/server/errors";
import { requireUser } from "@/server/auth/guards";
import { rateLimit } from "@/server/rate-limit";
import { notify } from "@/server/notifications/service";
import { audit } from "@/server/audit";
import { riderApplicationSchema, storeApplicationSchema } from "@/lib/validation";
import { slugify as baseSlugify } from "@/lib/slug";
import { getSetting } from "@/server/settings";

const slugify = (s: string) => baseSlugify(s, 40);

async function adminsWith(perm: string) {
  return db.user.findMany({
    where: { roles: { has: "ADMIN" }, status: "ACTIVE", adminMembership: { role: { permissions: { hasSome: ["*", perm] } } } },
    select: { id: true },
  });
}

/**
 * Seller application: creates a PENDING store (or ACTIVE when `sellers.requireApproval` is off). The applicant gets the SELLER role so they can
 * prepare their catalogue in Seller Center; nothing is public until an admin approves the store.
 */
export async function applyStoreAction(_: unknown, fd: FormData) {
  const res = await action(async () => {
    const me = await requireUser();
    await rateLimit("store-apply", me.id, 3, 86400);
    const v = parse(
      storeApplicationSchema.extend({
        documents: z.array(z.string().max(500)).min(1, "Upload at least one valid ID or business permit").max(6),
        agree: z.literal("on", { error: "You must accept the seller policies" }),
      }),
      fd,
    );
    const existing = await db.store.findFirst({ where: { ownerId: me.id, status: { in: ["PENDING", "ACTIVE", "SUSPENDED"] } } });
    if (existing) throw new AppError("You already have a store.", "CONFLICT");
    if (await db.store.findFirst({ where: { name: { equals: v.name, mode: "insensitive" } } }))
      throw new AppError("That store name is taken.", "CONFLICT", { name: ["Already taken"] });

    const needsReview = await getSetting("sellers.requireApproval");
    let slug = slugify(v.name);
    for (let i = 2; await db.store.findUnique({ where: { slug } }); i++) slug = `${slugify(v.name)}-${i}`;

    const store = await db.$transaction(async (tx) => {
      const s = await tx.store.create({
        data: {
          ownerId: me.id, slug, name: v.name, description: v.description || null, businessType: v.businessType,
          businessName: v.businessName || null, taxId: v.taxId || null, businessAddress: v.businessAddress, city: v.city, province: v.province,
          status: needsReview ? "PENDING" : "ACTIVE",
          ...(needsReview ? {} : { verifiedAt: new Date() }),
          storeDocs: { create: v.documents.map((url) => ({ kind: "OTHER", url })) },
          loyaltyProgram: { create: {} },
        },
      });
      if (!me.roles.includes("SELLER")) await tx.user.update({ where: { id: me.id }, data: { roles: { push: "SELLER" } } });
      await audit({ actorId: me.id, action: "store.apply", entityType: "Store", entityId: s.id }, tx);
      return s;
    });
    for (const a of await adminsWith("sellers.manage"))
      await notify({ userId: a.id, type: "SYSTEM", title: needsReview ? "New seller application" : "New store opened", body: needsReview ? `${store.name} is waiting for verification.` : `${store.name} opened (auto-approved).`, link: `/admin/sellers/${store.id}` });
    await notify(needsReview
      ? { userId: me.id, type: "SYSTEM", title: "Application received", body: "We'll review your store within 1–2 business days. Meanwhile, you can add products in Seller Center.", link: "/seller" }
      : { userId: me.id, type: "SYSTEM", title: "Your store is open 🎉", body: "Add products in Seller Center to start selling.", link: "/seller" });
    return store.id;
  });
  if (res.ok) redirect("/seller");
  return res;
}

/** Rider application: creates an unapproved RiderProfile; RIDER role is granted on approval. */
export async function applyRiderAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireUser();
    await rateLimit("rider-apply", me.id, 3, 86400);
    const v = parse(
      riderApplicationSchema.extend({
        documents: z.array(z.string().max(500)).min(1, "Upload your driver's license and OR/CR").max(6),
        phone: z.string().trim().regex(/^(\+639|09)\d{9}$/, "Use a PH mobile number"),
      }),
      fd,
    );
    if (await db.riderProfile.findUnique({ where: { userId: me.id } })) throw new AppError("You've already applied.", "CONFLICT");
    if (v.vehicleType !== "BICYCLE" && !v.plateNumber) throw new AppError("Plate number required for motor vehicles.", "VALIDATION", { plateNumber: ["Required"] });
    const phoneTaken = await db.user.findFirst({ where: { phone: v.phone, id: { not: me.id } } });
    if (phoneTaken) throw new AppError("That mobile number is used by another account.", "CONFLICT", { phone: ["Already in use"] });
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: me.id }, data: { phone: v.phone } });
      await tx.riderProfile.create({
        data: { userId: me.id, vehicleType: v.vehicleType, plateNumber: v.plateNumber || null, licenseNumber: v.licenseNumber, serviceArea: v.serviceArea, documents: v.documents },
      });
      await audit({ actorId: me.id, action: "rider.apply", entityType: "RiderProfile", entityId: me.id }, tx);
    });
    for (const a of await adminsWith("couriers.manage"))
      await notify({ userId: a.id, type: "SYSTEM", title: "New rider application", body: `${me.name} applied to deliver in ${v.serviceArea}.`, link: "/admin/riders" });
  }, "Application submitted! We'll notify you once you're approved.");
}
