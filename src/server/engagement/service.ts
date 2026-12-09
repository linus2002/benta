import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { notify } from "@/server/notifications/service";
import { productCardSelect, toCards, getActiveFlash } from "@/server/catalog/service";
import { flashPrice } from "@/server/promotions/pricing";

/** Wishlists, store follows, price watches, Q&A, authenticity checks, reports. */

export async function defaultWishlist(userId: string) {
  return db.wishlist.upsert({ where: { userId_name: { userId, name: "Favorites" } }, create: { userId, name: "Favorites" }, update: {} });
}

export async function toggleWishlist(userId: string, productId: string) {
  const wl = await defaultWishlist(userId);
  const key = { wishlistId_productId: { wishlistId: wl.id, productId } };
  const e = await db.wishlistItem.findUnique({ where: key });
  if (e) await db.wishlistItem.delete({ where: key });
  else await db.wishlistItem.create({ data: { wishlistId: wl.id, productId } });
  return !e;
}

export async function isWishlisted(userId: string, productId: string) {
  return !!(await db.wishlistItem.findFirst({ where: { productId, wishlist: { userId } } }));
}

export async function getWishlist(userId: string) {
  const items = await db.wishlistItem.findMany({ where: { wishlist: { userId } }, orderBy: { createdAt: "desc" }, include: { product: { select: productCardSelect } } });
  return toCards(items.map((i) => i.product));
}

export async function toggleFollowStore(userId: string, storeId: string) {
  const key = { storeId_userId: { storeId, userId } };
  const e = await db.storeFollower.findUnique({ where: key });
  if (e) {
    await db.$transaction([db.storeFollower.delete({ where: key }), db.store.update({ where: { id: storeId }, data: { followerCount: { decrement: 1 } } })]);
    return false;
  }
  const store = await db.store.findUnique({ where: { id: storeId }, select: { ownerId: true, status: true } });
  if (!store || store.status !== "ACTIVE") throw new AppError("Store not found.", "NOT_FOUND");
  if (store.ownerId === userId) throw new AppError("You can't follow your own store.", "CONFLICT");
  await db.$transaction([db.storeFollower.create({ data: { storeId, userId } }), db.store.update({ where: { id: storeId }, data: { followerCount: { increment: 1 } } })]);
  return true;
}

export async function isFollowing(userId: string, storeId: string) {
  return !!(await db.storeFollower.findUnique({ where: { storeId_userId: { storeId, userId } } }));
}

// ── Price tracking ─────────────────────────────────────────────────

export async function currentPrice(productId: string) {
  const p = await db.product.findUniqueOrThrow({ where: { id: productId }, select: { basePrice: true } });
  const f = (await getActiveFlash([productId])).get(productId);
  return f ? flashPrice(p.basePrice, f.discountBps) : p.basePrice;
}

export async function watchPrice(userId: string, productId: string, targetPrice: number | null) {
  const price = await currentPrice(productId);
  if (targetPrice != null && targetPrice >= price) throw new AppError("Target price should be below the current price.", "VALIDATION", { targetPrice: ["Must be below current price"] });
  return db.priceWatch.upsert({
    where: { userId_productId: { userId, productId } },
    create: { userId, productId, targetPrice, lastPrice: price },
    update: { targetPrice, lastPrice: price },
  });
}

export async function unwatchPrice(userId: string, productId: string) {
  await db.priceWatch.deleteMany({ where: { userId, productId } });
}

export async function getPriceWatch(userId: string, productId: string) {
  return db.priceWatch.findUnique({ where: { userId_productId: { userId, productId } } });
}

export async function listPriceWatches(userId: string) {
  const watches = await db.priceWatch.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, include: { product: { select: { ...productCardSelect, priceHistory: { orderBy: { recordedAt: "asc" }, select: { price: true, recordedAt: true } } } } } });
  const cards = await toCards(watches.map((w) => w.product));
  return watches.map((w, i) => ({ ...w, card: cards[i], history: w.product.priceHistory }));
}

/** Record price changes (called whenever a seller changes prices). Notifies back-in-stock watchers too. */
export async function afterProductPriceOrStockChange(productId: string, opts: { wasOutOfStock?: boolean }) {
  const product = await db.product.findUniqueOrThrow({ where: { id: productId }, select: { basePrice: true, name: true, slug: true, variants: { select: { stock: true } } } });
  const last = await db.priceHistory.findFirst({ where: { productId }, orderBy: { recordedAt: "desc" } });
  if (!last || last.price !== product.basePrice) await db.priceHistory.create({ data: { productId, price: product.basePrice } });
  const inStock = product.variants.some((v) => v.stock > 0);
  if (opts.wasOutOfStock && inStock) {
    const watchers = await db.priceWatch.findMany({ where: { productId, notifyRestock: true }, select: { userId: true } });
    const wish = await db.wishlistItem.findMany({ where: { productId }, select: { wishlist: { select: { userId: true } } } });
    const ids = [...new Set([...watchers.map((w) => w.userId), ...wish.map((w) => w.wishlist.userId)])];
    for (const userId of ids) await notify({ userId, type: "BACK_IN_STOCK", title: "Back in stock", body: `${product.name} is available again.`, link: `/product/${product.slug}` });
  }
}

// ── Q&A ────────────────────────────────────────────────────────────

export async function askQuestion(userId: string, productId: string, question: string) {
  const q = question.trim();
  if (q.length < 5) throw new AppError("Please write a longer question.", "VALIDATION", { question: ["Too short"] });
  const p = await db.product.findFirst({ where: { id: productId, status: "ACTIVE" }, select: { name: true, slug: true, store: { select: { ownerId: true } } } });
  if (!p) throw new AppError("Product not found.", "NOT_FOUND");
  const created = await db.productQuestion.create({ data: { productId, askerId: userId, question: q.slice(0, 500) } });
  await notify({ userId: p.store.ownerId, type: "MESSAGE", title: "New product question", body: `${p.name}: ${q.slice(0, 100)}`, link: "/seller/questions" });
  return created;
}

export async function answerQuestion(storeId: string, answererId: string, questionId: string, answer: string) {
  const q = await db.productQuestion.findFirst({ where: { id: questionId, product: { storeId } }, include: { product: { select: { slug: true, name: true } } } });
  if (!q) throw new AppError("Question not found.", "NOT_FOUND");
  await db.productQuestion.update({ where: { id: questionId }, data: { answer: answer.trim().slice(0, 1000), answererId, answeredAt: new Date() } });
  await notify({ userId: q.askerId, type: "MESSAGE", title: "Your question was answered", body: q.product.name, link: `/product/${q.product.slug}#qa` });
}

// ── Authenticity ───────────────────────────────────────────────────

export async function verifyAuthenticityCode(code: string) {
  const c = await db.authenticityCode.findUnique({
    where: { code: code.trim().toUpperCase() },
    include: { record: { include: { product: { select: { name: true, slug: true, store: { select: { name: true, slug: true, isOfficial: true } } } } } } },
  });
  if (!c) return { valid: false as const };
  const updated = await db.authenticityCode.update({ where: { code: c.code }, data: { verifiedCount: { increment: 1 }, firstVerifiedAt: c.firstVerifiedAt ?? new Date() } });
  return {
    valid: c.record.status === "VERIFIED",
    status: c.record.status,
    product: c.record.product,
    verifiedCount: updated.verifiedCount,
    firstVerifiedAt: updated.firstVerifiedAt,
    warning: updated.verifiedCount > 3 ? "This code has been checked many times. If you just bought this item and it's sealed, it may be a copy — please report it." : null,
  };
}

export async function submitReport(userId: string, input: { targetType: "USER" | "STORE" | "PRODUCT" | "REVIEW" | "MESSAGE" | "POST"; targetId: string; reason: string; details?: string }) {
  const dup = await db.report.findFirst({ where: { reporterId: userId, targetType: input.targetType, targetId: input.targetId, status: { in: ["OPEN", "INVESTIGATING"] } } });
  if (dup) throw new AppError("You've already reported this. Our team is reviewing it.", "CONFLICT");
  const isFraud = /counterfeit|fake|scam|fraud/i.test(input.reason);
  return db.report.create({ data: { reporterId: userId, targetType: input.targetType, targetId: input.targetId, reason: input.reason.slice(0, 120), details: input.details?.slice(0, 1000), isFraud } });
}
