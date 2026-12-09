import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications/service";
import { getSetting } from "@/server/settings";

export type AddressSnapshot = { recipient?: string; phone?: string; line1?: string; line2?: string | null; barangay?: string | null; city?: string | null; province?: string | null; postalCode?: string | null; lat?: number | null; lng?: number | null; name?: string; address?: string | null };

export async function setRiderOnline(userId: string, online: boolean, coords?: { lat: number; lng: number }) {
  return db.riderProfile.update({ where: { userId }, data: { isOnline: online, ...(coords ? { lat: coords.lat, lng: coords.lng } : {}) } });
}

export async function updateRiderLocation(userId: string, coords: { lat: number; lng: number }) {
  await db.riderProfile.update({ where: { userId }, data: coords });
}

export async function riderCounts(riderId: string) {
  const [offers, active] = await Promise.all([
    db.deliveryAssignment.count({ where: { riderId, status: "OFFERED", shipment: { status: "AWAITING_PICKUP", assignments: { none: { status: "ACCEPTED" } } } } }),
    db.deliveryAssignment.count({ where: { riderId, status: "ACCEPTED" } }),
  ]);
  return { offers, active };
}

export async function getAssignment(riderId: string, id: string) {
  return db.deliveryAssignment.findFirst({
    where: { id, riderId },
    include: {
      shipment: {
        include: {
          events: { orderBy: { createdAt: "desc" } },
          proof: true,
          order: {
            select: {
              id: true, number: true, total: true, status: true, buyerNote: true, shippingOption: true,
              checkout: { select: { paymentMethod: true } },
              store: { select: { name: true, owner: { select: { phone: true } } } },
              items: { select: { id: true, productName: true, variantName: true, quantity: true } },
            },
          },
        },
      },
    },
  });
}

export async function requestRiderPayout(riderId: string, input: { amount: number; method: "GCASH" | "MAYA" | "BANK"; accountName: string; accountNumber: string; bankName?: string | null }) {
  const min = await getSetting("payouts.minimumAmount");
  if (input.amount < min) throw new AppError(`Minimum payout is ₱${(min / 100).toLocaleString("en-PH")}.`, "VALIDATION", { amount: ["Below minimum"] });
  if (input.method === "BANK" && !input.bankName) throw new AppError("Enter the bank name.", "VALIDATION", { bankName: ["Required"] });
  const payout = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout:rider:${riderId}`}))`;
    if (await tx.payout.count({ where: { riderId, status: { in: ["REQUESTED", "APPROVED"] } } })) throw new AppError("You already have a payout in progress.", "CONFLICT");
    const bal = await tx.ledgerEntry.aggregate({ where: { riderId }, _sum: { amount: true } });
    if (input.amount > (bal._sum.amount ?? 0)) throw new AppError("Amount exceeds your available balance.", "VALIDATION", { amount: ["Exceeds balance"] });
    const p = await tx.payout.create({ data: { riderId, amount: input.amount, method: input.method, accountName: input.accountName, accountNumber: input.accountNumber, bankName: input.bankName || null } });
    await tx.ledgerEntry.create({ data: { riderId, payoutId: p.id, type: "PAYOUT", amount: -input.amount, note: `Payout request (${input.method})` } });
    return p;
  });
  await audit({ actorId: riderId, action: "payout.request", entityType: "Payout", entityId: payout.id, metadata: { amount: input.amount, rider: true } });
  const admins = await db.user.findMany({ where: { roles: { has: "ADMIN" }, status: "ACTIVE", adminMembership: { role: { permissions: { hasSome: ["*", "finance.payouts"] } } } }, select: { id: true } });
  for (const a of admins) await notify({ userId: a.id, type: "SYSTEM", title: "Rider payout requested", body: `₱${(input.amount / 100).toLocaleString("en-PH")} via ${input.method}`, link: "/admin/payouts" });
  return payout;
}
