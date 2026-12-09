"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { action, parse } from "@/server/errors";
import { requireAdmin } from "@/server/auth/guards";
import { pesoInput } from "@/lib/validation";
import * as people from "@/server/admin/people";
import * as ops from "@/server/admin/ops";
import * as platform from "@/server/admin/platform";
import * as fraud from "@/server/fraud/service";
import * as errorsSvc from "@/server/monitoring/errors";

const id = z.string().min(1).max(64);
const note = z.string().trim().max(1000).default("");
const dateInput = z.coerce.date({ error: "Pick a date" });
const optDate = z.union([z.literal(""), z.coerce.date()]).optional().transform((v) => (v instanceof Date ? v : null));
const bpsFromPercent = z.union([z.literal(""), z.coerce.number().min(0).max(50)]).optional().transform((v) => (typeof v === "number" ? Math.round(v * 100) : null));

// ── People ─────────────────────────────────────────────────────────

export async function setUserStatusAction(userId: string, status: "ACTIVE" | "SUSPENDED" | "BANNED", reason: string) {
  return action(async () => {
    const me = await requireAdmin("users.manage");
    await people.setUserStatus(me.id, id.parse(userId), z.enum(["ACTIVE", "SUSPENDED", "BANNED"]).parse(status), note.parse(reason));
    revalidatePath("/admin/users", "layout");
  }, status === "ACTIVE" ? "Account reinstated" : "Account suspended and signed out");
}

export async function reviewStoreAction(storeId: string, decision: people.StoreDecision, reason: string) {
  return action(async () => {
    const me = await requireAdmin("sellers.manage");
    await people.reviewStore(me.id, id.parse(storeId), z.enum(["approve", "reject", "suspend", "reinstate"]).parse(decision), note.parse(reason));
    revalidatePath("/admin", "layout");
  }, "Store updated");
}

export async function setStoreFlagsAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireAdmin("sellers.manage");
    const v = parse(z.object({ storeId: id, isOfficial: z.string().optional(), commission: bpsFromPercent }), fd);
    await people.setStoreFlags(me.id, v.storeId, { isOfficial: v.isOfficial === "on", commissionBps: v.commission });
    revalidatePath(`/admin/sellers/${v.storeId}`);
  }, "Store settings saved");
}

export async function reviewRiderAction(userId: string, decision: "approve" | "reject" | "suspend", reason: string) {
  return action(async () => {
    const me = await requireAdmin("couriers.manage");
    await people.reviewRider(me.id, id.parse(userId), z.enum(["approve", "reject", "suspend"]).parse(decision), note.parse(reason));
    revalidatePath("/admin", "layout");
  }, decision === "approve" ? "Rider approved" : decision === "reject" ? "Application rejected" : "Rider suspended");
}

export async function saveRoleAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireAdmin("admins.manage");
    const v = parse(z.object({ id: id.optional().or(z.literal("")), name: z.string().trim().min(3, "At least 3 characters").max(40), description: z.string().trim().max(200).optional(), permissions: z.array(z.string().max(40)).default([]) }), fd);
    await people.saveRole(me.id, { ...v, id: v.id || undefined });
    revalidatePath("/admin/roles");
  }, "Role saved");
}

export async function deleteRoleAction(roleId: string) {
  return action(async () => {
    const me = await requireAdmin("admins.manage");
    await people.deleteRole(me.id, id.parse(roleId));
    revalidatePath("/admin/roles");
  }, "Role deleted");
}

export async function setAdminAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireAdmin("admins.manage");
    const v = parse(z.object({ email: z.email("Enter a valid email"), roleId: id }), fd);
    await people.setAdminMembership(me.id, v.email, v.roleId);
    revalidatePath("/admin/roles");
  }, "Admin access granted");
}

export async function removeAdminAction(userId: string) {
  return action(async () => {
    const me = await requireAdmin("admins.manage");
    await people.removeAdmin(me.id, id.parse(userId));
    revalidatePath("/admin/roles");
  }, "Admin access removed");
}

// ── Catalog ────────────────────────────────────────────────────────

export async function reviewProductAction(productId: string, decision: "approve" | "reject" | "takedown", reason: string) {
  return action(async () => {
    const me = await requireAdmin("catalog.moderate");
    await ops.reviewProduct(me.id, id.parse(productId), z.enum(["approve", "reject", "takedown"]).parse(decision), note.parse(reason));
    revalidatePath("/admin", "layout");
  }, decision === "approve" ? "Product approved" : "Seller notified");
}

export async function saveCategoryAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireAdmin("catalog.moderate");
    const v = parse(z.object({
      id: id.optional().or(z.literal("")), name: z.string().trim().min(2, "Name required").max(60), slug: z.string().trim().max(60).optional(),
      parentId: z.string().max(64).optional(), icon: z.string().trim().max(40).optional(), sortOrder: z.coerce.number().int().min(0).max(999).default(0),
      isActive: z.string().optional(), requiresAuthenticity: z.string().optional(), commission: bpsFromPercent,
    }), fd);
    await ops.saveCategory(me.id, { id: v.id || undefined, name: v.name, slug: v.slug, parentId: v.parentId || null, icon: v.icon || null, sortOrder: v.sortOrder, isActive: v.isActive === "on", requiresAuthenticity: v.requiresAuthenticity === "on", commissionBps: v.commission });
    revalidatePath("/admin/categories");
  }, "Category saved");
}

export async function setDefaultCommissionAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireAdmin("finance.commissions");
    const v = parse(z.object({ rate: z.coerce.number({ error: "Enter a percentage" }).min(0).max(50) }), fd);
    await ops.setDefaultCommission(me.id, Math.round(v.rate * 100));
    revalidatePath("/admin/categories");
  }, "Default commission updated");
}

// ── Orders & money ─────────────────────────────────────────────────

export async function adminCancelOrderAction(orderId: string, reason: string) {
  return action(async () => {
    const me = await requireAdmin("orders.manage");
    const r = z.string().trim().min(5, "Give a reason").max(300).parse(reason);
    await ops.adminCancelOrder(me.id, id.parse(orderId), r);
    revalidatePath(`/admin/orders/${orderId}`);
  }, "Order cancelled");
}

export async function adminRefundAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireAdmin("finance.refunds");
    const v = parse(z.object({ orderId: id, amount: pesoInput, reason: z.string().trim().min(5, "Give a reason").max(300) }), fd);
    await ops.adminRefund(me.id, v.orderId, v.amount, v.reason);
    revalidatePath(`/admin/orders/${v.orderId}`);
  }, "Refund issued");
}

export async function retryRefundAction(refundId: string) {
  return action(async () => {
    const me = await requireAdmin("finance.refunds");
    await ops.retryRefund(me.id, id.parse(refundId));
    revalidatePath("/admin/refunds");
  }, "Refund sent");
}

export async function markRefundSentAction(refundId: string, reference: string) {
  return action(async () => {
    const me = await requireAdmin("finance.refunds");
    await ops.markRefundSent(me.id, id.parse(refundId), z.string().trim().min(4, "Enter the transfer reference").max(80).parse(reference));
    revalidatePath("/admin/refunds");
  }, "Refund marked as sent");
}

export async function decidePayoutAction(payoutId: string, decision: "approve" | "paid" | "reject", text: string) {
  return action(async () => {
    const me = await requireAdmin("finance.payouts");
    await ops.decidePayout(me.id, id.parse(payoutId), z.enum(["approve", "paid", "reject"]).parse(decision), note.parse(text));
    revalidatePath("/admin/payouts");
  }, decision === "approve" ? "Payout approved" : decision === "paid" ? "Payout marked as paid" : "Payout rejected and re-credited");
}

export async function resolveDisputeAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireAdmin("disputes.manage");
    const v = parse(z.object({ disputeId: id, outcome: z.enum(["review", "buyer", "seller"]), resolution: note, refund: z.union([z.literal(""), pesoInput]).optional() }), fd);
    if (v.outcome === "buyer" && typeof v.refund === "number") {
      // Refunds also need the refunds permission.
      await requireAdmin("finance.refunds");
    }
    await ops.resolveDispute(me.id, v.disputeId, { outcome: v.outcome, resolution: v.resolution, refundAmount: typeof v.refund === "number" ? v.refund : undefined });
    revalidatePath("/admin", "layout");
  }, "Dispute updated");
}

// ── Moderation ─────────────────────────────────────────────────────

export async function handleReportAction(reportId: string, act: platform.ReportAction, resolution: string) {
  return action(async () => {
    const me = await requireAdmin("content.moderate");
    await platform.handleReport(me.id, id.parse(reportId), z.enum(["investigate", "dismiss", "hide", "suspend"]).parse(act), note.parse(resolution));
    revalidatePath("/admin/reports");
  }, act === "investigate" ? "Marked as investigating" : act === "dismiss" ? "Report dismissed" : "Action taken");
}

export async function setContentStatusAction(kind: "review" | "post", targetId: string, visible: boolean) {
  return action(async () => {
    const me = await requireAdmin("content.moderate");
    await platform.setContentStatus(me.id, z.enum(["review", "post"]).parse(kind), id.parse(targetId), visible);
    revalidatePath("/admin/moderation");
  }, visible ? "Visible again" : "Hidden");
}

// ── Promotions, couriers, settings ─────────────────────────────────

export async function createPlatformVoucherAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireAdmin("promotions.manage");
    const raw = parse(z.object({
      code: z.string().trim().min(4, "4–20 characters").max(20).transform((s) => s.toUpperCase()).pipe(z.string().regex(/^[A-Z0-9]+$/, "Letters and numbers only")),
      title: z.string().trim().min(3, "Give it a title").max(80),
      discountType: z.enum(["PERCENT", "FIXED", "FREE_SHIPPING"]),
      value: z.coerce.number().min(0).max(1_000_000).default(0),
      maxDiscount: z.union([z.literal(""), pesoInput]).optional(),
      minSpend: z.union([z.literal(""), pesoInput]).optional(),
      usageLimit: z.union([z.literal(""), z.coerce.number().int().min(1).max(10_000_000)]).optional(),
      perUserLimit: z.coerce.number().int().min(1).max(100).default(1),
      isPublic: z.string().optional(),
      startsAt: dateInput,
      endsAt: dateInput,
    }), fd);
    await platform.createPlatformVoucher(me.id, {
      code: raw.code, title: raw.title, discountType: raw.discountType, value: raw.discountType === "FREE_SHIPPING" ? 0 : Math.round(raw.value * 100),
      maxDiscount: typeof raw.maxDiscount === "number" ? raw.maxDiscount : null, minSpend: typeof raw.minSpend === "number" ? raw.minSpend : 0,
      usageLimit: typeof raw.usageLimit === "number" ? raw.usageLimit : null, perUserLimit: raw.perUserLimit, isPublic: raw.isPublic === "on", startsAt: raw.startsAt, endsAt: raw.endsAt,
    });
    revalidatePath("/admin/promotions");
  }, "Platform voucher created");
}

export async function setPlatformVoucherActiveAction(voucherId: string, active: boolean) {
  return action(async () => {
    const me = await requireAdmin("promotions.manage");
    await platform.setPlatformVoucherActive(me.id, id.parse(voucherId), active);
    revalidatePath("/admin/promotions");
  }, active ? "Voucher activated" : "Voucher paused");
}

export async function saveBannerAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireAdmin("promotions.manage");
    const v = parse(z.object({
      id: id.optional().or(z.literal("")), title: z.string().trim().min(3, "Title required").max(80), subtitle: z.string().trim().max(160).optional(),
      image: z.array(z.string().max(500)).min(1, "Add an image").max(1), link: z.string().trim().min(1, "Link required").max(300),
      placement: z.enum(["HOME_HERO", "HOME_STRIP", "CATEGORY_TOP"]), sortOrder: z.coerce.number().int().min(0).max(99).default(0),
      startsAt: optDate, endsAt: optDate, isActive: z.string().optional(),
    }), fd);
    await platform.saveBanner(me.id, { id: v.id || undefined, title: v.title, subtitle: v.subtitle || null, imageUrl: v.image[0], link: v.link, placement: v.placement, sortOrder: v.sortOrder, startsAt: v.startsAt, endsAt: v.endsAt, isActive: v.isActive === "on" });
    revalidatePath("/admin/promotions");
    revalidatePath("/");
  }, "Banner saved");
}

export async function deleteBannerAction(bannerId: string) {
  return action(async () => {
    const me = await requireAdmin("promotions.manage");
    await platform.deleteBanner(me.id, id.parse(bannerId));
    revalidatePath("/admin/promotions");
  }, "Banner deleted");
}

export async function updateCourierAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireAdmin("couriers.manage");
    const v = parse(z.object({
      code: z.string().min(2).max(20), name: z.string().trim().min(2).max(40), isActive: z.string().optional(),
      baseFee: pesoInput, perKgFee: pesoInput, interIslandSurcharge: pesoInput,
      etaDaysMin: z.coerce.number().int().min(0).max(30), etaDaysMax: z.coerce.number().int().min(0).max(60), trackingUrl: z.string().trim().max(300).optional(),
    }), fd);
    await platform.updateCourier(me.id, v.code, { name: v.name, isActive: v.isActive === "on", baseFee: v.baseFee, perKgFee: v.perKgFee, interIslandSurcharge: v.interIslandSurcharge, etaDaysMin: v.etaDaysMin, etaDaysMax: v.etaDaysMax, trackingUrl: v.trackingUrl || null });
    revalidatePath("/admin/couriers");
  }, "Courier updated");
}

export async function updateSettingsAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireAdmin("settings.manage");
    const v = parse(z.object({
      enabledMethods: z.array(z.string().max(20)).default([]),
      autoCompleteDays: z.coerce.number().int(), returnWindowDays: z.coerce.number().int(),
      requireProductApproval: z.string().optional(), requireSellerApproval: z.string().optional(), codRequiresVerifiedPhone: z.string().optional(),
      minimumPayout: pesoInput, abandonedCartHours: z.coerce.number().int().min(1).max(720),
      maintenanceMessage: z.string().trim().max(300).optional(),
    }), fd);
    await platform.updateSettings(me.id, {
      "payments.enabledMethods": v.enabledMethods, "orders.autoCompleteDays": v.autoCompleteDays, "orders.returnWindowDays": v.returnWindowDays,
      "catalog.requireProductApproval": v.requireProductApproval === "on", "sellers.requireApproval": v.requireSellerApproval === "on",
      "checkout.codRequiresVerifiedPhone": v.codRequiresVerifiedPhone === "on",
      "payouts.minimumAmount": v.minimumPayout, "marketing.abandonedCartHours": v.abandonedCartHours, "platform.maintenanceMessage": v.maintenanceMessage ?? "",
    });
    revalidatePath("/", "layout");
  }, "Settings saved");
}

// ── Fraud / risk ───────────────────────────────────────────────────

export async function clearRiskAction(orderId: string, reason: string) {
  return action(async () => {
    const me = await requireAdmin("fraud.manage");
    await fraud.recordRiskDecision(me.id, id.parse(orderId), "CLEARED", note.parse(reason));
    revalidatePath("/admin/risk");
  }, "Marked as safe");
}

/** Confirmed fraud: cancel the order (refunding anything paid) and optionally suspend the buyer. */
export async function confirmFraudAction(orderId: string, reason: string, suspendBuyer: boolean) {
  return action(async () => {
    const me = await requireAdmin("fraud.manage");
    const r = z.string().trim().min(5, "Give a reason").max(300).parse(reason);
    const oid = id.parse(orderId);
    await fraud.recordRiskDecision(me.id, oid, "CONFIRMED", r);
    const order = await ops.getOrderAdmin(oid);
    if (order && ["PENDING_PAYMENT", "TO_PROCESS", "READY_TO_SHIP"].includes(order.status)) await ops.adminCancelOrder(me.id, oid, `Fraud: ${r}`);
    if (suspendBuyer && order) await people.setUserStatus(me.id, order.buyerId, "SUSPENDED", `Fraud: ${r}`);
    revalidatePath("/admin/risk");
  }, suspendBuyer ? "Order cancelled and buyer suspended" : "Order cancelled");
}

// ── Error monitoring ───────────────────────────────────────────────

export async function setErrorStatusAction(groupId: string, status: "OPEN" | "RESOLVED" | "IGNORED") {
  return action(async () => {
    await requireAdmin("settings.manage");
    await errorsSvc.setErrorStatus(id.parse(groupId), z.enum(["OPEN", "RESOLVED", "IGNORED"]).parse(status));
    revalidatePath("/admin/errors");
  }, status === "RESOLVED" ? "Marked resolved" : status === "IGNORED" ? "Ignored" : "Reopened");
}
