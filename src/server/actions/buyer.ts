"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/server/db";
import { action, AppError, parse } from "@/server/errors";
import { requireUser } from "@/server/auth/guards";
import { rateLimit } from "@/server/rate-limit";
import { addressSchema, phPhoneSchema } from "@/lib/validation";
import * as engagement from "@/server/engagement/service";
import * as reviews from "@/server/reviews/service";
import * as orders from "@/server/orders/service";
import * as chat from "@/server/chat/service";
import * as social from "@/server/social/service";
import * as live from "@/server/live/service";
import * as groupbuy from "@/server/groupbuy/service";
import { markRead } from "@/server/notifications/service";
import { placeOrder, quoteCheckout, type CheckoutInput } from "@/server/checkout/service";
import { addToCart, setAllSelected } from "@/server/cart/service";
import { sandboxSignature } from "@/lib/integrations/payments/sandbox";
import { handlePaymentWebhook } from "@/server/payments/service";
import { randomUUID } from "node:crypto";

const id = z.string().min(1).max(64);

// ── Engagement ──────────────────────────────────────────────────────
export async function toggleWishlistAction(productId: string) {
  return action(async () => {
    const me = await requireUser();
    const on = await engagement.toggleWishlist(me.id, id.parse(productId));
    revalidatePath("/account/wishlist");
    return on;
  });
}

export async function toggleFollowStoreAction(storeId: string) {
  return action(async () => {
    const me = await requireUser();
    return engagement.toggleFollowStore(me.id, id.parse(storeId));
  });
}

export async function watchPriceAction(productId: string, targetPesos: number | null) {
  return action(async () => {
    const me = await requireUser();
    const target = targetPesos == null || Number.isNaN(targetPesos) ? null : Math.round(targetPesos * 100);
    await engagement.watchPrice(me.id, id.parse(productId), target);
    revalidatePath("/account/price-alerts");
  }, "We'll notify you when the price drops.");
}

export async function unwatchPriceAction(productId: string) {
  return action(async () => {
    const me = await requireUser();
    await engagement.unwatchPrice(me.id, id.parse(productId));
    revalidatePath("/account/price-alerts");
  }, "Price alert removed");
}

export async function askQuestionAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireUser();
    await rateLimit("question", me.id, 10, 3600);
    const v = parse(z.object({ productId: id, question: z.string().min(5, "Please write a longer question").max(500) }), fd);
    await engagement.askQuestion(me.id, v.productId, v.question);
  }, "Question sent to the seller");
}

export async function reportAction(input: { targetType: "USER" | "STORE" | "PRODUCT" | "REVIEW" | "MESSAGE" | "POST"; targetId: string; reason: string; details?: string }) {
  return action(async () => {
    const me = await requireUser();
    await rateLimit("report", me.id, 20, 3600);
    await engagement.submitReport(me.id, parse(z.object({ targetType: z.enum(["USER", "STORE", "PRODUCT", "REVIEW", "MESSAGE", "POST"]), targetId: id, reason: z.string().min(3).max(120), details: z.string().max(1000).optional() }), input));
  }, "Thanks — our trust & safety team will review this.");
}

// ── Reviews ─────────────────────────────────────────────────────────
export async function createReviewAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireUser();
    await rateLimit("review", me.id, 20, 3600);
    const v = parse(
      z.object({
        orderItemId: id,
        rating: z.coerce.number().int().min(1, "Choose a rating").max(5),
        sellerRating: z.coerce.number().int().min(1).max(5).optional(),
        deliveryRating: z.coerce.number().int().min(1).max(5).optional(),
        body: z.string().max(2000).optional(),
        media: z.array(z.string().max(500)).max(6).default([]),
      }),
      fd,
    );
    await reviews.createReview(me.id, v);
    revalidatePath("/account/reviews");
  }, "Thanks for your review!");
}

export async function voteHelpfulAction(reviewId: string) {
  return action(async () => {
    const me = await requireUser();
    return reviews.voteHelpful(me.id, id.parse(reviewId));
  });
}

// ── Addresses ───────────────────────────────────────────────────────
export async function saveAddressAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireUser();
    const v = parse(addressSchema.extend({ id: z.string().optional() }), fd);
    const count = await db.address.count({ where: { userId: me.id } });
    if (!v.id && count >= 10) throw new AppError("You can save up to 10 addresses.", "VALIDATION");
    const isDefault = v.isDefault || count === 0;
    const data = { label: v.label, recipient: v.recipient, phone: v.phone, line1: v.line1, line2: v.line2 || null, barangay: v.barangay, city: v.city, province: v.province, region: v.region, postalCode: v.postalCode, isDefault };
    const saved = await db.$transaction(async (tx) => {
      if (isDefault) await tx.address.updateMany({ where: { userId: me.id }, data: { isDefault: false } });
      if (v.id) {
        const own = await tx.address.findFirst({ where: { id: v.id, userId: me.id } });
        if (!own) throw new AppError("Address not found.", "NOT_FOUND");
        return tx.address.update({ where: { id: v.id }, data });
      }
      return tx.address.create({ data: { ...data, userId: me.id } });
    });
    revalidatePath("/account/addresses");
    revalidatePath("/checkout");
    return { id: saved.id };
  }, "Address saved");
}

export async function deleteAddressAction(addressId: string) {
  return action(async () => {
    const me = await requireUser();
    const a = await db.address.findFirst({ where: { id: addressId, userId: me.id } });
    if (!a) throw new AppError("Address not found.", "NOT_FOUND");
    await db.address.delete({ where: { id: a.id } });
    if (a.isDefault) {
      const next = await db.address.findFirst({ where: { userId: me.id }, orderBy: { createdAt: "asc" } });
      if (next) await db.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    revalidatePath("/account/addresses");
  }, "Address removed");
}

// ── Profile ─────────────────────────────────────────────────────────
export async function updateProfileAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireUser();
    const v = parse(
      z.object({
        name: z.string().trim().min(2).max(80),
        phone: phPhoneSchema.optional().or(z.literal("")),
        bio: z.string().max(300).optional(),
        avatar: z.array(z.string()).max(1).optional(),
        notifyEmail: z.coerce.boolean().optional(),
        notifySms: z.coerce.boolean().optional(),
        marketingOptIn: z.coerce.boolean().optional(),
      }),
      fd,
    );
    if (v.phone) {
      const taken = await db.user.findFirst({ where: { phone: v.phone, id: { not: me.id } } });
      if (taken) throw new AppError("That mobile number is used by another account.", "CONFLICT", { phone: ["Already in use"] });
    }
    const current = await db.user.findUniqueOrThrow({ where: { id: me.id }, select: { phone: true } });
    const phone = v.phone || null;
    await db.user.update({
      where: { id: me.id },
      data: {
        // A new number has to be verified again by SMS.
        ...(phone !== current.phone ? { phoneVerifiedAt: null } : {}),
        name: v.name, phone, avatarUrl: v.avatar?.[0] ?? undefined,
        profile: { upsert: { create: { bio: v.bio, notifyEmail: !!v.notifyEmail, notifySms: !!v.notifySms, marketingOptIn: !!v.marketingOptIn }, update: { bio: v.bio, notifyEmail: !!v.notifyEmail, notifySms: !!v.notifySms, marketingOptIn: !!v.marketingOptIn } } },
      },
    });
  }, "Profile updated");
}

// ── Cart / buy now ──────────────────────────────────────────────────
export async function buyNowAction(input: { variantId: string; quantity: number }) {
  const res = await action(async () => {
    const me = await requireUser();
    const v = z.object({ variantId: id, quantity: z.number().int().min(1).max(99) }).parse(input);
    await setAllSelected(me.id, false);
    await addToCart(me.id, v.variantId, v.quantity);
  });
  if (res.ok) redirect("/checkout");
  return res;
}

// ── Checkout ────────────────────────────────────────────────────────
const checkoutSchema = z.object({
  addressId: id,
  paymentMethod: z.enum(["COD", "GCASH", "MAYA", "CARD", "BANK_TRANSFER"]),
  shipping: z.record(z.string(), z.enum(["STANDARD", "EXPRESS", "SAME_DAY"])).default({}),
  storeVouchers: z.record(z.string(), z.string().max(40)).default({}),
  platformVoucher: z.string().max(40).nullable().optional(),
  notes: z.record(z.string(), z.string().max(500)).optional(),
});

export async function quoteCheckoutAction(input: CheckoutInput) {
  return action(async () => {
    const me = await requireUser();
    const q = await quoteCheckout(me.id, checkoutSchema.parse(input));
    // Serialisable view model for the client
    return {
      groups: q.groups.map((g) => ({
        storeId: g.store.id, storeName: g.store.name, subtotal: g.subtotal,
        lines: g.lines.map((l) => ({ id: l.id, productSlug: l.productSlug, productName: l.productName, variantName: l.variantName, image: l.image, unitPrice: l.unitPrice, quantity: l.quantity })), shipping: g.shipping, shippingOptions: g.shippingOptions,
        storeVoucher: g.storeVoucher, storeVoucherError: g.storeVoucherError, promos: g.promos, loyalty: g.loyalty,
        storeDiscount: g.storeDiscount, platformDiscount: g.platformDiscount, shippingDiscount: g.shippingDiscount, total: g.total,
      })),
      platformVoucher: q.platformVoucher, platformVoucherError: q.platformVoucherError,
      subtotal: q.subtotal, shippingTotal: q.shippingTotal, discountTotal: q.discountTotal, grandTotal: q.grandTotal,
      codAvailable: q.codAvailable, codBlockedReason: q.codBlockedReason, enabledMethods: q.enabledMethods,
    };
  });
}

export async function placeOrderAction(input: CheckoutInput & { idempotencyKey: string }) {
  const res = await action(async () => {
    const me = await requireUser();
    await rateLimit("checkout", me.id, 10, 300);
    const v = checkoutSchema.extend({ idempotencyKey: z.uuid() }).parse(input);
    return placeOrder(me, v);
  });
  if (res.ok) redirect(res.data.redirectTo);
  return res;
}

/** Sandbox gateway: buyer approves/declines; delivered through the signed webhook path. */
export async function sandboxPayAction(paymentId: string, outcome: "paid" | "failed") {
  const res = await action(async () => {
    if (process.env.NODE_ENV === "production") throw new AppError("Sandbox payments are disabled.", "FORBIDDEN");
    const me = await requireUser();
    const payment = await db.payment.findFirst({ where: { id: paymentId, provider: "sandbox", checkout: { userId: me.id } } });
    if (!payment) throw new AppError("Payment not found.", "NOT_FOUND");
    const body = JSON.stringify({ eventId: `sbxevt_${randomUUID()}`, outcome, providerRef: payment.providerRef, paymentId: payment.id, amount: payment.amount });
    const headers = new Headers({ "x-sandbox-signature": sandboxSignature(body) });
    await handlePaymentWebhook("sandbox", body, headers);
    return payment.checkoutId;
  });
  if (res.ok) redirect(`/checkout/complete/${res.data}`);
  return res;
}

// ── Buyer orders ────────────────────────────────────────────────────
export async function cancelOrderAction(orderId: string, reason: string) {
  return action(async () => {
    const me = await requireUser();
    await orders.buyerCancel(me.id, id.parse(orderId), z.string().min(3).max(200).parse(reason));
    revalidatePath(`/account/orders/${orderId}`);
  }, "Order cancelled");
}

export async function confirmReceivedAction(orderId: string) {
  return action(async () => {
    const me = await requireUser();
    await orders.buyerConfirmReceived(me.id, id.parse(orderId));
    revalidatePath(`/account/orders/${orderId}`);
  }, "Thanks! Order completed.");
}

export async function requestReturnAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireUser();
    const v = parse(z.object({ orderId: id, reason: z.string().min(3, "Choose a reason").max(120), details: z.string().max(1000).optional(), evidence: z.array(z.string()).max(6).default([]) }), fd);
    await orders.requestReturn(me.id, v.orderId, v);
    revalidatePath(`/account/orders/${v.orderId}`);
  }, "Return requested. The seller will respond within 2 days.");
}

export async function openDisputeAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireUser();
    const v = parse(z.object({ orderId: id, reason: z.string().min(3).max(120), details: z.string().min(10, "Please describe the problem").max(2000) }), fd);
    await orders.openDispute(me.id, v.orderId, v.reason, v.details);
    revalidatePath(`/account/orders/${v.orderId}`);
  }, "Dispute opened. Our support team will get back to you.");
}

// ── Notifications ───────────────────────────────────────────────────
export async function markNotificationsReadAction(ids?: string[]) {
  return action(async () => {
    const me = await requireUser();
    await markRead(me.id, ids);
    revalidatePath("/notifications");
  });
}

// ── Chat ────────────────────────────────────────────────────────────
export async function openChatAction(storeId: string, opts?: { productId?: string; orderId?: string }) {
  const res = await action(async () => {
    const me = await requireUser();
    const convId = await chat.openConversation(me.id, id.parse(storeId), { orderId: opts?.orderId });
    if (opts?.productId) {
      const already = await db.message.findFirst({ where: { conversationId: convId, productId: opts.productId, createdAt: { gt: new Date(Date.now() - 3600_000) } } });
      if (!already) await chat.sendMessage(me.id, convId, { productId: opts.productId });
    }
    if (opts?.orderId) await chat.sendMessage(me.id, convId, { orderId: opts.orderId });
    return convId;
  });
  if (res.ok) redirect(`/messages/${res.data}`);
  return res;
}

export async function sendMessageAction(conversationId: string, input: { body?: string; attachments?: string[]; productId?: string; orderId?: string }) {
  return action(async () => {
    const me = await requireUser();
    await rateLimit("chat", me.id, 40, 60);
    const v = z.object({ body: z.string().max(2000).optional(), attachments: z.array(z.string().max(500)).max(6).optional(), productId: z.string().optional(), orderId: z.string().optional() }).parse(input);
    const m = await chat.sendMessage(me.id, id.parse(conversationId), v);
    return { id: m.id };
  });
}

export async function markConversationReadAction(conversationId: string) {
  return action(async () => {
    const me = await requireUser();
    await chat.markConversationRead(me.id, id.parse(conversationId));
  });
}

export async function setBlockedAction(conversationId: string, block: boolean) {
  return action(async () => {
    const me = await requireUser();
    await chat.setBlocked(me.id, id.parse(conversationId), block);
    revalidatePath(`/messages/${conversationId}`);
  }, block ? "Blocked. They can no longer message you." : "Unblocked");
}

// ── Social ──────────────────────────────────────────────────────────
export async function createPostAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireUser();
    await rateLimit("post", me.id, 10, 3600);
    const v = parse(z.object({ body: z.string().min(2, "Write something").max(2000), media: z.array(z.string()).max(6).default([]), productIds: z.array(z.string()).max(6).default([]), asStoreId: z.string().optional() }), fd);
    await social.createPost(me.id, v);
    revalidatePath("/feed");
  }, "Posted!");
}

export async function toggleLikeAction(postId: string) {
  return action(async () => {
    const me = await requireUser();
    return social.toggleLike(me.id, id.parse(postId));
  });
}

export async function addCommentAction(postId: string, body: string) {
  return action(async () => {
    const me = await requireUser();
    await rateLimit("comment", me.id, 30, 600);
    await social.addComment(me.id, id.parse(postId), body);
    revalidatePath(`/feed/${postId}`);
  });
}

export async function deletePostAction(postId: string) {
  return action(async () => {
    const me = await requireUser();
    await social.deletePost(me.id, id.parse(postId), me.roles.includes("ADMIN"));
    revalidatePath("/feed");
  }, "Post deleted");
}

export async function createCollectionAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireUser();
    const v = parse(z.object({ title: z.string().min(2).max(80), description: z.string().max(300).optional(), isPublic: z.coerce.boolean().default(false) }), fd);
    const c = await social.createCollection(me.id, v);
    revalidatePath("/account/collections");
    return { id: c.id };
  }, "Collection created");
}

export async function toggleCollectionItemAction(collectionId: string, productId: string) {
  return action(async () => {
    const me = await requireUser();
    return social.toggleCollectionItem(me.id, id.parse(collectionId), id.parse(productId));
  });
}

// ── Live ────────────────────────────────────────────────────────────
export async function liveCommentAction(livestreamId: string, body: string) {
  return action(async () => {
    const me = await requireUser();
    await rateLimit("livecomment", me.id, 20, 60);
    await live.postLiveComment(me.id, id.parse(livestreamId), body);
  });
}

export async function claimLiveVoucherAction(voucherId: string) {
  return action(async () => {
    const me = await requireUser();
    return live.claimLiveVoucher(me.id, id.parse(voucherId));
  });
}

// ── Group buy ───────────────────────────────────────────────────────
export async function joinGroupBuyAction(_: unknown, fd: FormData) {
  return action(async () => {
    const me = await requireUser();
    const v = parse(z.object({ groupBuyId: id, variantId: id, quantity: z.coerce.number().int().min(1).max(5), addressId: z.string().min(1, "Add a delivery address first"), ref: z.string().optional() }), fd);
    await groupbuy.joinGroupBuy(me.id, v.groupBuyId, { variantId: v.variantId, quantity: v.quantity, addressId: v.addressId, invitedById: v.ref });
    revalidatePath(`/group-buys/${v.groupBuyId}`);
  }, "You're in! We'll notify you when the group closes.");
}

export async function leaveGroupBuyAction(groupBuyId: string) {
  return action(async () => {
    const me = await requireUser();
    await groupbuy.leaveGroupBuy(me.id, id.parse(groupBuyId));
    revalidatePath(`/group-buys/${groupBuyId}`);
  }, "You left the group buy");
}

// ── Vouchers ────────────────────────────────────────────────────────
export async function claimVoucherAction(voucherId: string) {
  return action(async () => {
    const me = await requireUser();
    const v = await db.voucher.findUnique({ where: { id: id.parse(voucherId) } });
    if (!v || !v.isActive || !v.isPublic || v.endsAt < new Date()) throw new AppError("Voucher unavailable.", "NOT_FOUND");
    await db.voucherClaim.upsert({ where: { voucherId_userId: { voucherId: v.id, userId: me.id } }, create: { voucherId: v.id, userId: me.id }, update: {} });
    revalidatePath("/account/vouchers");
  }, "Voucher saved to your wallet");
}
