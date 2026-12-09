"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { action, AppError, parse } from "@/server/errors";
import { getAccessibleStores, requireStore, requireUser, STORE_COOKIE } from "@/server/auth/guards";
import { rateLimit } from "@/server/rate-limit";
import { pesoInput } from "@/lib/validation";
import { STORE_PERMISSIONS } from "@/config/site";
import * as products from "@/server/seller/products";
import * as store from "@/server/seller/store";
import * as orders from "@/server/orders/service";
import * as shipping from "@/server/shipping/service";
import * as live from "@/server/live/service";
import * as groupbuy from "@/server/groupbuy/service";
import { answerQuestion, afterProductPriceOrStockChange } from "@/server/engagement/service";
import { replyToReview } from "@/server/reviews/service";
import { syncStoreAgentMembership } from "@/server/chat/service";
import { db } from "@/server/db";

const id = z.string().min(1).max(64);
const centavos = z.number().int().min(0).max(1_000_000_000);
const dateInput = z.coerce.date({ error: "Pick a date and time" });

export async function switchStoreAction(storeId: string) {
  return action(async () => {
    const me = await requireUser();
    const stores = await getAccessibleStores(me.id);
    if (!stores.some((s) => s.id === storeId)) throw new AppError("Store not found.", "NOT_FOUND");
    (await cookies()).set(STORE_COOKIE, storeId, { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 365 });
    revalidatePath("/seller", "layout");
  });
}

// ── Products ───────────────────────────────────────────────────────

const productSchema = z.object({
  name: z.string().trim().min(5, "Name must be at least 5 characters").max(150),
  description: z.string().trim().min(20, "Describe the product in at least 20 characters").max(5000),
  categoryId: z.string().min(1, "Choose a category"),
  brandName: z.string().trim().max(60).nullish(),
  condition: z.enum(["NEW", "USED_LIKE_NEW", "USED_GOOD", "USED_FAIR"]),
  images: z.array(z.string().max(500)).max(9),
  videoUrl: z.string().max(500).nullish(),
  tags: z.array(z.string().max(30)).max(15),
  weightGrams: z.number().int().min(1, "Enter the package weight").max(100_000),
  lengthCm: z.number().int().min(1).max(500).nullish(),
  widthCm: z.number().int().min(1).max(500).nullish(),
  heightCm: z.number().int().min(1).max(500).nullish(),
  warranty: z.string().trim().max(100).nullish(),
  lowStockThreshold: z.number().int().min(0).max(10_000),
  specs: z.array(z.object({ label: z.string().max(60), value: z.string().max(200) })).max(30),
  options: z.array(z.object({ name: z.string().trim().max(30), values: z.array(z.string().trim().min(1).max(40)).max(30) })).max(3),
  variants: z.array(z.object({
    id: z.string().optional(),
    sku: z.string().trim().min(1, "Every variant needs a SKU").max(40).regex(/^[A-Za-z0-9._-]+$/, "SKU: letters, numbers, . _ - only"),
    barcode: z.string().trim().max(40).nullish(),
    name: z.string().trim().max(80),
    options: z.record(z.string(), z.string()),
    price: centavos,
    compareAtPrice: centavos.nullish(),
    stock: z.number().int().min(0).max(1_000_000),
    isActive: z.boolean(),
    imageUrl: z.string().max(500).nullish(),
  })).min(1, "Add at least one variant").max(100),
});

export async function saveProductAction(productId: string | null, input: z.input<typeof productSchema>, publish: boolean) {
  return action(async () => {
    const ctx = await requireStore("products");
    const v = parse(productSchema, input);
    const p = await products.saveProduct(ctx.store.id, ctx.user.id, v, { id: productId ?? undefined, publish });
    revalidatePath("/seller/products");
    return { id: p.id, status: p.status };
  }, publish ? "Product submitted" : "Draft saved");
}

export async function setProductStatusAction(productId: string, to: "ARCHIVED" | "DRAFT" | "PUBLISH") {
  return action(async () => {
    const ctx = await requireStore("products");
    const p = await products.setProductStatus(ctx.store.id, ctx.user.id, id.parse(productId), z.enum(["ARCHIVED", "DRAFT", "PUBLISH"]).parse(to));
    revalidatePath("/seller/products");
    return { status: p.status };
  }, to === "ARCHIVED" ? "Product archived" : to === "PUBLISH" ? "Product submitted" : "Moved to drafts");
}

export async function deleteProductAction(productId: string) {
  return action(async () => {
    const ctx = await requireStore("products");
    const r = await products.deleteProduct(ctx.store.id, ctx.user.id, id.parse(productId));
    revalidatePath("/seller/products");
    return r;
  });
}

export async function importProductsAction(_: unknown, fd: FormData) {
  return action(async () => {
    const ctx = await requireStore("products");
    await rateLimit("csv-import", ctx.user.id, 10, 3600);
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new AppError("Choose a CSV file.", "VALIDATION", { file: ["Required"] });
    if (file.size > 2_000_000) throw new AppError("File is larger than 2 MB.", "VALIDATION", { file: ["Too large"] });
    const r = await products.importProductsCsv(ctx.store.id, ctx.user.id, await file.text());
    revalidatePath("/seller/products");
    return r;
  });
}

export async function adjustStockAction(variantId: string, mode: "set" | "add", quantity: number) {
  return action(async () => {
    const ctx = await requireStore("products");
    const q = z.number().int().min(-1_000_000).max(1_000_000).parse(quantity);
    const r = await products.adjustStock(ctx.store.id, ctx.user.id, id.parse(variantId), { mode: z.enum(["set", "add"]).parse(mode), quantity: q, reason: mode === "add" && q > 0 ? "RESTOCK" : "ADJUSTMENT" });
    await afterProductPriceOrStockChange(r.productId, { wasOutOfStock: r.wasOutOfStock });
    revalidatePath("/seller/inventory");
    return { stock: r.stock };
  }, "Stock updated");
}

// ── Orders ─────────────────────────────────────────────────────────

export async function arrangeShipmentAction(orderId: string, manualTracking?: string) {
  return action(async () => {
    const ctx = await requireStore("orders");
    await shipping.arrangeShipment(ctx.store.id, ctx.user.id, id.parse(orderId), z.string().trim().max(40).optional().parse(manualTracking || undefined));
    revalidatePath(`/seller/orders/${orderId}`);
  }, "Shipment arranged — print the label and pack the order");
}

/** Bulk "Arrange shipment" for the orders list. Returns a line per order. */
export async function arrangeShipmentsAction(orderIds: string[]) {
  return action(async () => {
    const ctx = await requireStore("orders");
    const ids = z.array(id).min(1, "Select at least one order").max(50, "Up to 50 orders at a time").parse(orderIds);
    const results = await shipping.arrangeShipments(ctx.store.id, ctx.user.id, ids);
    revalidatePath("/seller/orders");
    return results;
  });
}

export async function handToCourierAction(orderId: string) {
  return action(async () => {
    const ctx = await requireStore("orders");
    await shipping.markHandedToCourier(ctx.store.id, ctx.user.id, id.parse(orderId));
    revalidatePath(`/seller/orders/${orderId}`);
  }, "Marked as shipped");
}

export async function sellerCancelAction(orderId: string, reason: string) {
  return action(async () => {
    const ctx = await requireStore("orders");
    await orders.sellerCancel(ctx.store.id, ctx.user.id, id.parse(orderId), z.string().trim().min(3, "Give a reason").max(300).parse(reason));
    revalidatePath(`/seller/orders/${orderId}`);
  }, "Order cancelled");
}

export async function respondReturnAction(orderId: string, approve: boolean, note: string) {
  return action(async () => {
    const ctx = await requireStore("orders");
    await orders.respondToReturn(ctx.store.id, ctx.user.id, id.parse(orderId), approve, z.string().trim().max(500).parse(note));
    revalidatePath(`/seller/orders/${orderId}`);
  }, approve ? "Return approved" : "Return declined");
}

export async function confirmReturnReceivedAction(orderId: string) {
  return action(async () => {
    const ctx = await requireStore("orders");
    await orders.confirmReturnReceived(ctx.store.id, ctx.user.id, id.parse(orderId));
    revalidatePath(`/seller/orders/${orderId}`);
  }, "Return received — refund is being processed");
}

// ── Q&A, reviews ───────────────────────────────────────────────────

export async function answerQuestionAction(questionId: string, answer: string) {
  return action(async () => {
    const ctx = await requireStore("chat");
    await answerQuestion(ctx.store.id, ctx.user.id, id.parse(questionId), z.string().trim().min(2, "Write an answer").max(1000).parse(answer));
    revalidatePath("/seller/questions");
  }, "Answer posted");
}

export async function replyReviewAction(reviewId: string, reply: string) {
  return action(async () => {
    const ctx = await requireStore("chat");
    await replyToReview(ctx.store.id, id.parse(reviewId), z.string().trim().min(2, "Write a reply").max(1000).parse(reply));
    revalidatePath("/seller/reviews");
  }, "Reply posted");
}

// ── Vouchers & promotions ──────────────────────────────────────────

export async function createVoucherAction(_: unknown, fd: FormData) {
  return action(async () => {
    const ctx = await requireStore("promotions");
    const raw = parse(z.object({
      code: z.string().trim().min(4, "4–20 characters").max(20),
      title: z.string().trim().min(3, "Give it a title").max(80),
      discountType: z.enum(["PERCENT", "FIXED", "FREE_SHIPPING"]),
      value: z.coerce.number().min(0).max(1_000_000).default(0),
      maxDiscount: z.union([z.literal(""), pesoInput]).optional(),
      minSpend: z.union([z.literal(""), pesoInput]).optional(),
      usageLimit: z.union([z.literal(""), z.coerce.number().int().min(1).max(1_000_000)]).optional(),
      perUserLimit: z.coerce.number().int().min(1).max(100).default(1),
      isPublic: z.string().optional(),
      startsAt: dateInput,
      endsAt: dateInput,
    }), fd);
    const value = raw.discountType === "PERCENT" ? Math.round(raw.value * 100) : raw.discountType === "FIXED" ? Math.round(raw.value * 100) : 0;
    await store.createStoreVoucher(ctx.store.id, ctx.user.id, {
      code: raw.code, title: raw.title, discountType: raw.discountType, value,
      maxDiscount: typeof raw.maxDiscount === "number" ? raw.maxDiscount : null, minSpend: typeof raw.minSpend === "number" ? raw.minSpend : 0,
      usageLimit: typeof raw.usageLimit === "number" ? raw.usageLimit : null, perUserLimit: raw.perUserLimit, isPublic: raw.isPublic === "on",
      startsAt: raw.startsAt, endsAt: raw.endsAt,
    });
    revalidatePath("/seller/vouchers");
  }, "Voucher created");
}

export async function setVoucherActiveAction(voucherId: string, active: boolean) {
  return action(async () => {
    const ctx = await requireStore("promotions");
    await store.setVoucherActive(ctx.store.id, ctx.user.id, id.parse(voucherId), active);
    revalidatePath("/seller/vouchers");
  }, active ? "Voucher activated" : "Voucher paused");
}

const promotionSchema = z.object({
  type: z.enum(["FLASH_SALE", "BUNDLE", "BOGO"]),
  name: z.string().trim().min(3, "Name the promotion").max(80),
  description: z.string().trim().max(300).nullish(),
  startsAt: dateInput,
  endsAt: dateInput,
  discountPercent: z.number().min(1).max(90).nullish(),
  buyQty: z.number().int().min(1).max(10).nullish(),
  getQty: z.number().int().min(1).max(10).nullish(),
  bundleQty: z.number().int().min(2).max(20).nullish(),
  bundlePrice: centavos.nullish(),
  items: z.array(z.object({ productId: id, stockLimit: z.number().int().min(1).max(100_000).nullish() })).min(1, "Pick at least one product").max(50),
});

export async function createPromotionAction(input: z.input<typeof promotionSchema>) {
  return action(async () => {
    const ctx = await requireStore("promotions");
    const v = parse(promotionSchema, input);
    await store.createPromotion(ctx.store.id, ctx.user.id, { ...v, discountBps: v.discountPercent ? Math.round(v.discountPercent * 100) : null });
    revalidatePath("/seller/promotions");
  }, "Promotion created");
}

export async function setPromotionActiveAction(promotionId: string, active: boolean) {
  return action(async () => {
    const ctx = await requireStore("promotions");
    await store.setPromotionActive(ctx.store.id, ctx.user.id, id.parse(promotionId), active);
    revalidatePath("/seller/promotions");
  }, active ? "Promotion activated" : "Promotion paused");
}

// ── Finance ────────────────────────────────────────────────────────

export async function requestPayoutAction(_: unknown, fd: FormData) {
  return action(async () => {
    const ctx = await requireStore("finance");
    await rateLimit("payout", ctx.user.id, 5, 3600);
    const v = parse(z.object({
      amount: pesoInput,
      method: z.enum(["GCASH", "MAYA", "BANK"]),
      accountName: z.string().trim().min(3, "Account name required").max(80),
      accountNumber: z.string().trim().min(6, "Account number required").max(40).regex(/^[0-9 -]+$/, "Digits only"),
      bankName: z.string().trim().max(60).optional(),
    }), fd);
    await store.requestPayout(ctx.store.id, ctx.user.id, v);
    revalidatePath("/seller/finance");
  }, "Payout requested — we'll notify you once it's processed");
}

// ── Settings & staff ───────────────────────────────────────────────

export async function updateStoreAction(_: unknown, fd: FormData) {
  return action(async () => {
    const ctx = await requireStore("settings");
    const v = parse(z.object({
      name: z.string().trim().min(3, "At least 3 characters").max(60),
      description: z.string().trim().max(1000).optional(),
      logo: z.array(z.string().max(500)).max(1).default([]),
      cover: z.array(z.string().max(500)).max(1).default([]),
      announcement: z.string().trim().max(200).optional(),
      policies: z.string().trim().max(3000).optional(),
      businessAddress: z.string().trim().max(200).optional(),
      city: z.string().trim().max(60).optional(),
      province: z.string().trim().max(60).optional(),
      isOpen: z.string().optional(),
    }), fd);
    await store.updateStoreProfile(ctx.store.id, ctx.user.id, {
      name: v.name, description: v.description || null, logoUrl: v.logo[0] ?? null, coverUrl: v.cover[0] ?? null, announcement: v.announcement || null,
      policies: v.policies || null, businessAddress: v.businessAddress || null, city: v.city || null, province: v.province || null, isOpen: v.isOpen === "on",
    });
    revalidatePath("/seller", "layout");
  }, "Store settings saved");
}

export async function addStaffAction(_: unknown, fd: FormData) {
  return action(async () => {
    const ctx = await requireStore("settings");
    if (!ctx.isOwner) throw new AppError("Only the store owner can manage staff.", "FORBIDDEN");
    const v = parse(z.object({ email: z.email("Enter a valid email"), role: z.enum(["MANAGER", "STAFF"]), permissions: z.array(z.enum(Object.keys(STORE_PERMISSIONS) as [string, ...string[]])).default([]) }), fd);
    await store.addStaff(ctx.store.id, ctx.user.id, v);
    if (v.permissions.includes("chat")) {
      const u = await db.user.findUnique({ where: { email: v.email.toLowerCase() }, select: { id: true } });
      if (u) await syncStoreAgentMembership(ctx.store.id, u.id);
    }
    revalidatePath("/seller/settings");
  }, "Staff member saved");
}

export async function removeStaffAction(staffId: string) {
  return action(async () => {
    const ctx = await requireStore("settings");
    if (!ctx.isOwner) throw new AppError("Only the store owner can manage staff.", "FORBIDDEN");
    await store.removeStaff(ctx.store.id, ctx.user.id, id.parse(staffId));
    revalidatePath("/seller/settings");
  }, "Staff member removed");
}

// ── Live ───────────────────────────────────────────────────────────

export async function scheduleLiveAction(_: unknown, fd: FormData) {
  return action(async () => {
    const ctx = await requireStore("live");
    const v = parse(z.object({
      title: z.string().trim().min(5, "At least 5 characters").max(100),
      description: z.string().trim().max(500).optional(),
      cover: z.array(z.string().max(500)).max(1).default([]),
      scheduledAt: dateInput,
      streamUrl: z.union([z.literal(""), z.url("Enter a valid HLS URL (https://…/index.m3u8)")]).optional(),
      productIds: z.array(id).min(1, "Feature at least one product").max(30),
    }), fd);
    if (v.scheduledAt.getTime() < Date.now() - 5 * 60_000) throw new AppError("Pick a future time.", "VALIDATION", { scheduledAt: ["In the past"] });
    const l = await live.scheduleLivestream(ctx.store.id, { title: v.title, description: v.description, coverUrl: v.cover[0], scheduledAt: v.scheduledAt, productIds: v.productIds, streamUrl: v.streamUrl || undefined });
    revalidatePath("/seller/live");
    return { id: l.id };
  }, "Livestream scheduled");
}

export async function liveControlAction(liveId: string, op: "start" | "end" | "cancel") {
  return action(async () => {
    const ctx = await requireStore("live");
    const lid = id.parse(liveId);
    if (op === "start") await live.startLivestream(ctx.store.id, lid);
    else if (op === "end") await live.endLivestream(ctx.store.id, lid);
    else await live.cancelLivestream(ctx.store.id, lid);
    revalidatePath("/seller/live");
  }, op === "start" ? "You're live!" : op === "end" ? "Stream ended" : "Stream cancelled");
}

export async function pinLiveProductAction(liveId: string, productId: string | null) {
  return action(async () => {
    const ctx = await requireStore("live");
    await live.pinLiveProduct(ctx.store.id, id.parse(liveId), productId ? id.parse(productId) : null);
  });
}

export async function createLiveVoucherAction(liveId: string, input: { code: string; title: string; value: number; minSpend: number; usageLimit: number }) {
  return action(async () => {
    const ctx = await requireStore("live");
    const v = z.object({
      code: z.string().trim().regex(/^[A-Za-z0-9-]{4,20}$/, "Code: 4–20 letters/numbers"),
      title: z.string().trim().min(3).max(60),
      value: z.number().min(1).max(100_000),
      minSpend: z.number().min(0).max(1_000_000),
      usageLimit: z.number().int().min(1).max(10_000),
    }).parse(input);
    if (await db.voucher.findUnique({ where: { code: v.code.toUpperCase() } })) throw new AppError("That voucher code is taken.", "VALIDATION", { code: ["Already used"] });
    await live.createLiveVoucher(ctx.store.id, id.parse(liveId), { ...v, value: Math.round(v.value * 100), minSpend: Math.round(v.minSpend * 100) });
    revalidatePath("/seller/live");
  }, "Voucher dropped to viewers");
}

// ── Group buys ─────────────────────────────────────────────────────

export async function createGroupBuyAction(_: unknown, fd: FormData) {
  return action(async () => {
    const ctx = await requireStore("promotions");
    const v = parse(z.object({
      productId: z.string().min(1, "Choose a product"),
      title: z.string().trim().min(5, "At least 5 characters").max(100),
      groupPrice: pesoInput,
      minParticipants: z.coerce.number().int().min(2, "At least 2").max(1000),
      maxParticipants: z.union([z.literal(""), z.coerce.number().int().min(2).max(10_000)]).optional(),
      deadline: dateInput,
    }), fd);
    const gb = await groupbuy.createGroupBuy(ctx.store.id, { ...v, maxParticipants: typeof v.maxParticipants === "number" ? v.maxParticipants : null }, ctx.user.id);
    revalidatePath("/seller/group-buys");
    return { id: gb.id };
  }, "Group buy launched");
}
