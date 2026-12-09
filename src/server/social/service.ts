import "server-only";
import { db } from "@/server/db";
import { AppError } from "@/server/errors";
import { notify } from "@/server/notifications/service";
import type { Prisma } from "@/generated/prisma/client";

/** Social shopping feed: posts by stores & shoppers, likes, comments, follows, collections. */

const postInclude = (viewerId: string | null) =>
  ({
    author: { select: { id: true, name: true, avatarUrl: true } },
    store: { select: { id: true, name: true, slug: true, logoUrl: true, isOfficial: true } },
    products: { include: { product: { select: { id: true, slug: true, name: true, basePrice: true, images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } } } } },
    likes: viewerId ? { where: { userId: viewerId }, select: { userId: true } } : false,
    comments: { orderBy: { createdAt: "asc" }, take: 3, include: { user: { select: { name: true } } } },
  }) satisfies Prisma.PostInclude;

export async function getFeed(viewerId: string | null, opts: { tab?: "foryou" | "following"; cursor?: string; authorId?: string; storeId?: string }) {
  let where: Prisma.PostWhereInput = { status: "PUBLISHED" };
  if (opts.authorId) where.authorId = opts.authorId;
  if (opts.storeId) where.storeId = opts.storeId;
  if (opts.tab === "following" && viewerId) {
    const [stores, users] = await Promise.all([
      db.storeFollower.findMany({ where: { userId: viewerId }, select: { storeId: true } }),
      db.userFollow.findMany({ where: { followerId: viewerId }, select: { followeeId: true } }),
    ]);
    where = { ...where, OR: [{ storeId: { in: stores.map((s) => s.storeId) } }, { authorId: { in: users.map((u) => u.followeeId) } }] };
  }
  const posts = await db.post.findMany({
    where,
    orderBy: opts.tab === "foryou" ? [{ createdAt: "desc" }] : [{ createdAt: "desc" }],
    take: 11,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    include: postInclude(viewerId),
  });
  const next = posts.length > 10 ? posts.pop()!.id : null;
  return { posts: posts.map((p) => ({ ...p, liked: Array.isArray(p.likes) && p.likes.length > 0 })), next };
}

export async function createPost(userId: string, input: { body: string; media: string[]; productIds: string[]; asStoreId?: string | null }) {
  const body = input.body.trim();
  if (body.length < 2) throw new AppError("Write something to share.", "VALIDATION", { body: ["Required"] });
  if (input.asStoreId) {
    const ok = await db.store.findFirst({ where: { id: input.asStoreId, OR: [{ ownerId: userId }, { staff: { some: { userId, permissions: { hasSome: ["promotions", "*"] } } } }] } });
    if (!ok) throw new AppError("You can't post for this store.", "FORBIDDEN");
  }
  const products = await db.product.findMany({ where: { id: { in: input.productIds.slice(0, 6) }, status: "ACTIVE" }, select: { id: true } });
  return db.post.create({
    data: { authorId: userId, storeId: input.asStoreId || null, body: body.slice(0, 2000), media: input.media.slice(0, 6), products: { create: products.map((p) => ({ productId: p.id })) } },
  });
}

export async function toggleLike(userId: string, postId: string) {
  const existing = await db.postLike.findUnique({ where: { postId_userId: { postId, userId } } });
  if (existing) {
    await db.$transaction([db.postLike.delete({ where: { postId_userId: { postId, userId } } }), db.post.update({ where: { id: postId }, data: { likeCount: { decrement: 1 } } })]);
    return false;
  }
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, status: true } });
  if (!post || post.status !== "PUBLISHED") throw new AppError("Post not found.", "NOT_FOUND");
  await db.$transaction([db.postLike.create({ data: { postId, userId } }), db.post.update({ where: { id: postId }, data: { likeCount: { increment: 1 } } })]);
  return true;
}

export async function addComment(userId: string, postId: string, body: string) {
  const text = body.trim().slice(0, 500);
  if (!text) throw new AppError("Comment is empty.", "VALIDATION");
  const post = await db.post.findUnique({ where: { id: postId }, select: { authorId: true, status: true } });
  if (!post || post.status !== "PUBLISHED") throw new AppError("Post not found.", "NOT_FOUND");
  const [c] = await db.$transaction([db.postComment.create({ data: { postId, userId, body: text } }), db.post.update({ where: { id: postId }, data: { commentCount: { increment: 1 } } })]);
  if (post.authorId !== userId) await notify({ userId: post.authorId, type: "SYSTEM", title: "New comment on your post", body: text.slice(0, 100), link: `/feed/${postId}` });
  return c;
}

export async function deletePost(userId: string, postId: string, isAdmin = false) {
  const p = await db.post.findUnique({ where: { id: postId } });
  if (!p || (!isAdmin && p.authorId !== userId)) throw new AppError("Post not found.", "NOT_FOUND");
  await db.post.delete({ where: { id: postId } });
}

export async function getPost(viewerId: string | null, id: string) {
  const p = await db.post.findFirst({ where: { id, status: "PUBLISHED" }, include: { ...postInclude(viewerId), comments: { orderBy: { createdAt: "asc" }, include: { user: { select: { name: true, avatarUrl: true } } } } } });
  return p ? { ...p, liked: Array.isArray(p.likes) && p.likes.length > 0 } : null;
}

export async function toggleFollowUser(followerId: string, followeeId: string) {
  if (followerId === followeeId) throw new AppError("You can't follow yourself.", "VALIDATION");
  const e = await db.userFollow.findUnique({ where: { followerId_followeeId: { followerId, followeeId } } });
  if (e) {
    await db.userFollow.delete({ where: { followerId_followeeId: { followerId, followeeId } } });
    return false;
  }
  await db.userFollow.create({ data: { followerId, followeeId } });
  return true;
}

// Collections (shareable curated lists)
export async function listCollections(userId?: string) {
  return db.collection.findMany({
    where: userId ? { userId } : { isPublic: true },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: { user: { select: { name: true } }, items: { take: 4, include: { product: { select: { slug: true, images: { take: 1, orderBy: { sortOrder: "asc" }, select: { url: true } } } } } }, _count: { select: { items: true } } },
  });
}

export async function getCollection(id: string, viewerId: string | null) {
  const c = await db.collection.findUnique({
    where: { id },
    include: { user: { select: { id: true, name: true } }, items: { include: { product: { select: { id: true } } } } },
  });
  if (!c || (!c.isPublic && c.userId !== viewerId)) return null;
  return c;
}

export async function createCollection(userId: string, input: { title: string; description?: string; isPublic: boolean }) {
  return db.collection.create({ data: { userId, title: input.title.slice(0, 80), description: input.description?.slice(0, 300), isPublic: input.isPublic } });
}

export async function toggleCollectionItem(userId: string, collectionId: string, productId: string) {
  const c = await db.collection.findFirst({ where: { id: collectionId, userId } });
  if (!c) throw new AppError("Collection not found.", "NOT_FOUND");
  const key = { collectionId_productId: { collectionId, productId } };
  const e = await db.collectionItem.findUnique({ where: key });
  if (e) await db.collectionItem.delete({ where: key });
  else await db.collectionItem.create({ data: { collectionId, productId } });
  return !e;
}
