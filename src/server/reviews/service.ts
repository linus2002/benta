import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { notify } from "@/server/notifications/service";
import type { Prisma } from "@/generated/prisma/client";
import { reviewerLinkedToStore } from "@/server/fraud/service";

/**
 * Verified-purchase reviews. A review is tied 1:1 to a COMPLETED order item.
 * Suspicious review heuristics flag (not delete) reviews for moderation.
 */

export function suspicionScore(input: { body?: string | null; rating: number; accountAgeDays: number; reviewsLast24h: number; sameTextCount: number; linkedToStore?: boolean }) {
  let s = 0;
  // Reviewer shares a phone, address or network with the seller's team: likely self-reviewing.
  if (input.linkedToStore) s += 0.7;
  const text = (input.body ?? "").trim();
  if (input.accountAgeDays < 2) s += 0.3;
  if (input.reviewsLast24h >= 5) s += 0.3;
  if (input.sameTextCount > 0) s += 0.4;
  if (text.length > 0 && text.length < 6 && (input.rating === 5 || input.rating === 1)) s += 0.1;
  if (/(https?:\/\/|www\.|\b09\d{9}\b|whatsapp|telegram)/i.test(text)) s += 0.4;
  if (/(.)\1{6,}/.test(text)) s += 0.2;
  return Math.min(1, s);
}

export async function recomputeRatings(productId: string, storeId: string) {
  const [p, s] = await Promise.all([
    db.review.aggregate({ where: { productId, status: "PUBLISHED" }, _avg: { rating: true }, _count: true }),
    db.review.aggregate({ where: { storeId, status: "PUBLISHED", sellerRating: { not: null } }, _avg: { sellerRating: true }, _count: true }),
  ]);
  await db.product.update({ where: { id: productId }, data: { rating: p._avg.rating ?? 0, ratingCount: p._count } });
  await db.store.update({ where: { id: storeId }, data: { rating: s._avg.sellerRating ?? 0, ratingCount: s._count } });
}

export async function createReview(userId: string, input: { orderItemId: string; rating: number; sellerRating?: number; deliveryRating?: number; body?: string; media: string[] }) {
  const item = await db.orderItem.findFirst({ where: { id: input.orderItemId, order: { buyerId: userId } }, include: { order: { select: { status: true, storeId: true, number: true, store: { select: { ownerId: true } } } }, review: true } });
  if (!item) throw new AppError("Purchase not found.", "NOT_FOUND");
  if (item.order.status !== "COMPLETED") throw new AppError("You can review after confirming you received the order.", "CONFLICT");
  if (item.review) throw new AppError("You've already reviewed this item.", "CONFLICT");
  if (input.rating < 1 || input.rating > 5) throw new AppError("Choose 1–5 stars.", "VALIDATION", { rating: ["Required"] });

  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { createdAt: true } });
  const body = input.body?.trim().slice(0, 2000) || null;
  const [recent, same, linkedToStore] = await Promise.all([
    db.review.count({ where: { userId, createdAt: { gt: new Date(Date.now() - 86400_000) } } }),
    body && body.length > 15 ? db.review.count({ where: { body, userId: { not: userId } } }) : 0,
    reviewerLinkedToStore(userId, item.order.storeId),
  ]);
  const score = suspicionScore({ body, rating: input.rating, accountAgeDays: (Date.now() - user.createdAt.getTime()) / 86400_000, reviewsLast24h: recent, sameTextCount: same, linkedToStore });

  const review = await db.$transaction(async (tx) => {
    const r = await tx.review.create({
      data: {
        productId: item.productId, orderItemId: item.id, userId, storeId: item.order.storeId, rating: input.rating, sellerRating: input.sellerRating, deliveryRating: input.deliveryRating,
        body, media: input.media.slice(0, 6), suspicionScore: score, status: score >= 0.6 ? "FLAGGED" : "PUBLISHED",
      },
    });
    await tx.orderItem.update({ where: { id: item.id }, data: { reviewed: true } });
    return r;
  });
  await recomputeRatings(item.productId, item.order.storeId);
  await notify({ userId: item.order.store.ownerId, type: "REVIEW", title: `New ${input.rating}★ review`, body: `${item.productName}: ${body?.slice(0, 80) ?? "(no comment)"}`, link: "/seller/reviews" });
  return review;
}

export async function listProductReviews(productId: string, opts: { page?: number; rating?: number; withMedia?: boolean; viewerId?: string | null }) {
  const take = 10;
  const page = Math.max(1, opts.page ?? 1);
  const where: Prisma.ReviewWhereInput = { productId, status: "PUBLISHED", ...(opts.rating ? { rating: opts.rating } : {}), ...(opts.withMedia ? { media: { isEmpty: false } } : {}) };
  const [items, total, dist] = await Promise.all([
    db.review.findMany({
      where, orderBy: [{ helpfulCount: "desc" }, { createdAt: "desc" }], take, skip: (page - 1) * take,
      include: { user: { select: { name: true, avatarUrl: true } }, orderItem: { select: { variantName: true } }, votes: opts.viewerId ? { where: { userId: opts.viewerId }, select: { userId: true } } : false },
    }),
    db.review.count({ where }),
    db.review.groupBy({ by: ["rating"], where: { productId, status: "PUBLISHED" }, _count: true }),
  ]);
  const distribution = [5, 4, 3, 2, 1].map((r) => ({ rating: r, count: dist.find((d) => d.rating === r)?._count ?? 0 }));
  return { items, total, page, pages: Math.max(1, Math.ceil(total / take)), distribution };
}

/** Extractive review summary (used by product page & AI assistant fallback). */
export async function reviewHighlights(productId: string) {
  const reviews = await db.review.findMany({ where: { productId, status: "PUBLISHED", body: { not: null } }, select: { rating: true, body: true }, take: 200 });
  const POS = ["sulit", "great", "quality", "fast", "legit", "worth", "love", "recommended", "good", "responsive", "maganda", "ganda"];
  const NEG = ["scratch", "late", "slow", "broken", "different", "damaged", "defect", "missing", "fake", "small"];
  const count = (words: string[]) => words.map((w) => ({ w, n: reviews.filter((r) => r.body!.toLowerCase().includes(w)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 4);
  const avg = reviews.length ? reviews.reduce((a, r) => a + r.rating, 0) / reviews.length : 0;
  return { total: reviews.length, avg, positives: count(POS), negatives: count(NEG) };
}

export async function voteHelpful(userId: string, reviewId: string) {
  const key = { reviewId_userId: { reviewId, userId } };
  const exists = await db.reviewVote.findUnique({ where: key });
  if (exists) {
    await db.$transaction([db.reviewVote.delete({ where: key }), db.review.update({ where: { id: reviewId }, data: { helpfulCount: { decrement: 1 } } })]);
    return false;
  }
  const r = await db.review.findUnique({ where: { id: reviewId }, select: { userId: true } });
  if (!r) throw new AppError("Review not found.", "NOT_FOUND");
  if (r.userId === userId) throw new AppError("You can't vote on your own review.", "CONFLICT");
  await db.$transaction([db.reviewVote.create({ data: { reviewId, userId } }), db.review.update({ where: { id: reviewId }, data: { helpfulCount: { increment: 1 } } })]);
  return true;
}

export async function replyToReview(storeId: string, reviewId: string, reply: string) {
  const r = await db.review.findFirst({ where: { id: reviewId, storeId } });
  if (!r) throw new AppError("Review not found.", "NOT_FOUND");
  await db.review.update({ where: { id: reviewId }, data: { sellerReply: reply.trim().slice(0, 1000), sellerRepliedAt: new Date() } });
  await notify({ userId: r.userId, type: "REVIEW", title: "The seller replied to your review", body: reply.slice(0, 100), link: `/account/reviews` });
}

export async function moderateReview(reviewId: string, status: "PUBLISHED" | "HIDDEN") {
  const r = await db.review.update({ where: { id: reviewId }, data: { status } });
  await recomputeRatings(r.productId, r.storeId);
  return r;
}

export async function pendingReviewItems(userId: string) {
  return db.orderItem.findMany({
    where: { order: { buyerId: userId, status: "COMPLETED" }, reviewed: false },
    orderBy: { order: { completedAt: "desc" } },
    take: 50,
    include: { order: { select: { number: true, completedAt: true, store: { select: { name: true } } } } },
  });
}
