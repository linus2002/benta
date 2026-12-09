import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { notify } from "@/server/notifications/service";
import { addressKey, scoreOrderRisk, type RiskReason } from "./rules";
import type { Prisma } from "@/generated/prisma/client";

/** Loopback/private addresses say nothing about who is behind them (dev machines, proxies, NAT). */
export function isPublicIp(ip: string | null | undefined): ip is string {
  if (!ip) return false;
  const v = ip.replace(/^::ffff:/, "");
  return !/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|fc|fd|fe80:)/i.test(v) && v !== "localhost";
}

/** Other accounts that share a delivery phone/address or a public sign-in IP with this user. */
export async function linkedAccounts(userId: string, hint?: { phone?: string | null; line1?: string | null; barangay?: string | null; city?: string | null }) {
  const since = new Date(Date.now() - 30 * 86400_000);
  const [mine, sessions] = await Promise.all([
    db.address.findMany({ where: { userId }, select: { phone: true, line1: true, barangay: true, city: true } }),
    db.session.findMany({ where: { userId, lastUsedAt: { gt: since } }, select: { ip: true } }),
  ]);
  const addrs = hint ? [...mine, { phone: hint.phone ?? "", line1: hint.line1 ?? "", barangay: hint.barangay ?? "", city: hint.city ?? "" }] : mine;
  const phones = [...new Set(addrs.map((a) => a.phone).filter(Boolean))];
  const keys = new Set(addrs.map(addressKey).filter((k) => k.replace(/\|/g, "").length > 0));
  const cities = [...new Set(addrs.map((a) => a.city).filter(Boolean))];
  const ips = [...new Set(sessions.map((s) => s.ip).filter(isPublicIp))];

  const [byPhoneRows, sameCity, byIpRows, byUserPhone] = await Promise.all([
    phones.length ? db.address.findMany({ where: { phone: { in: phones }, userId: { not: userId } }, select: { userId: true }, distinct: ["userId"], take: 50 }) : [],
    cities.length ? db.address.findMany({ where: { userId: { not: userId }, city: { in: cities, mode: "insensitive" } }, select: { userId: true, line1: true, barangay: true, city: true }, take: 2000 }) : [],
    ips.length ? db.session.findMany({ where: { ip: { in: ips }, userId: { not: userId }, lastUsedAt: { gt: since } }, select: { userId: true }, distinct: ["userId"], take: 50 }) : [],
    phones.length ? db.user.findMany({ where: { phone: { in: phones }, id: { not: userId } }, select: { id: true } }) : [],
  ]);
  const byAddress = new Set([...byPhoneRows.map((r) => r.userId), ...byUserPhone.map((u) => u.id)]);
  for (const a of sameCity) if (keys.has(addressKey(a))) byAddress.add(a.userId);
  return { byAddress: [...byAddress], byIp: [...new Set(byIpRows.map((r) => r.userId))] };
}

type Snapshot = { phone?: string; line1?: string; barangay?: string; city?: string };

/** Scores every order in a checkout right after it is placed. Never blocks the sale. */
export async function assessCheckoutRisk(checkoutId: string) {
  const checkout = await db.checkout.findUnique({
    where: { id: checkoutId },
    include: {
      user: { select: { id: true, name: true, createdAt: true, phoneVerifiedAt: true } },
      orders: { select: { id: true, number: true, total: true, subtotal: true, discount: true, platformDiscount: true, storeId: true, items: { select: { quantity: true } } } },
    },
  });
  if (!checkout) return [];
  const buyer = checkout.user;
  const to = (checkout.shippingAddress ?? {}) as Snapshot;
  const orderIds = checkout.orders.map((o) => o.id);

  const [links, failed, recent] = await Promise.all([
    linkedAccounts(buyer.id, to),
    db.orderEvent.findMany({ where: { status: "FAILED_DELIVERY", order: { buyerId: buyer.id, id: { notIn: orderIds } } }, select: { orderId: true }, distinct: ["orderId"] }),
    db.checkout.count({ where: { userId: buyer.id, id: { not: checkoutId }, createdAt: { gt: new Date(Date.now() - 3600_000) } } }),
  ]);

  const results = [];
  for (const o of checkout.orders) {
    const r = scoreOrderRisk({
      paymentMethod: checkout.paymentMethod,
      orderTotal: o.total,
      discountShare: o.subtotal > 0 ? (o.discount + o.platformDiscount) / o.subtotal : 0,
      maxLineQuantity: Math.max(0, ...o.items.map((i) => i.quantity)),
      accountAgeHours: (Date.now() - buyer.createdAt.getTime()) / 3600_000,
      phoneVerified: !!buyer.phoneVerifiedAt,
      failedDeliveries: failed.length,
      recentCheckouts: recent,
      accountsSharingAddress: links.byAddress.length,
      accountsSharingIp: links.byIp.length,
    });
    await db.order.update({ where: { id: o.id }, data: { riskScore: r.score, riskLevel: r.level, riskReasons: r.reasons as unknown as Prisma.InputJsonValue } });
    if (r.level === "HIGH") {
      const admins = await db.user.findMany({ where: { status: "ACTIVE", adminMembership: { role: { permissions: { hasSome: ["*", "fraud.manage"] } } } }, select: { id: true }, take: 20 });
      for (const a of admins) {
        await notify({ userId: a.id, type: "SECURITY", title: `High-risk order ${o.number}`, body: `Risk ${r.score}/100: ${r.reasons.slice(0, 2).map((x) => x.label).join("; ")}`, link: `/admin/risk` });
      }
    }
    results.push({ orderId: o.id, ...r });
  }
  return results;
}

/** Reviewer shares a phone/address/IP with the store's owner or staff (self-reviewing). */
export async function reviewerLinkedToStore(userId: string, storeId: string) {
  const store = await db.store.findUnique({ where: { id: storeId }, select: { ownerId: true, staff: { select: { userId: true } } } });
  if (!store) return false;
  const team = new Set([store.ownerId, ...store.staff.map((s) => s.userId)]);
  if (team.has(userId)) return true;
  const links = await linkedAccounts(userId);
  return [...links.byAddress, ...links.byIp].some((id) => team.has(id));
}

// ── Admin review queue ─────────────────────────────────────────────

export async function listRiskOrders(opts: { tab: "open" | "reviewed"; page?: number }) {
  const take = 20;
  const page = Math.max(1, opts.page ?? 1);
  const where: Prisma.OrderWhereInput =
    opts.tab === "open"
      ? { riskLevel: { in: ["HIGH", "MEDIUM"] }, riskReviewedAt: null, status: { notIn: ["CANCELLED", "COMPLETED", "REFUNDED"] } }
      : { riskReviewedAt: { not: null } };
  const [items, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: opts.tab === "open" ? [{ riskScore: "desc" }, { createdAt: "desc" }] : [{ riskReviewedAt: "desc" }],
      take,
      skip: (page - 1) * take,
      select: {
        id: true, number: true, status: true, total: true, createdAt: true, riskScore: true, riskLevel: true, riskReasons: true, riskDecision: true, riskReviewedAt: true,
        buyer: { select: { id: true, name: true, email: true, status: true } },
        store: { select: { name: true } },
        checkout: { select: { paymentMethod: true } },
      },
    }),
    db.order.count({ where }),
  ]);
  return { items: items.map((o) => ({ ...o, riskReasons: o.riskReasons as unknown as RiskReason[] })), total, page, pages: Math.max(1, Math.ceil(total / take)) };
}

export const openRiskCount = () => db.order.count({ where: { riskLevel: "HIGH", riskReviewedAt: null, status: { notIn: ["CANCELLED", "COMPLETED", "REFUNDED"] } } });

/** Records the admin's call. Cancelling/suspending is done by the caller with the existing admin services. */
export async function recordRiskDecision(adminId: string, orderId: string, decision: "CLEARED" | "CONFIRMED", note?: string) {
  const o = await db.order.findUnique({ where: { id: orderId }, select: { riskReviewedAt: true, number: true } });
  if (!o) throw new AppError("Order not found.", "NOT_FOUND");
  if (o.riskReviewedAt) throw new AppError("This order was already reviewed.", "CONFLICT");
  await db.order.update({ where: { id: orderId }, data: { riskDecision: decision, riskReviewedAt: new Date(), riskReviewedById: adminId } });
  await audit({ actorId: adminId, action: `risk.${decision.toLowerCase()}`, entityType: "Order", entityId: orderId, metadata: { note: note ?? null } });
  return o;
}
