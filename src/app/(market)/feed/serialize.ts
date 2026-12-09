import type { PostView } from "@/components/feed/post-card";

type Raw = {
  id: string; body: string; media: string[]; createdAt: Date; likeCount: number; commentCount: number; liked: boolean;
  author: { id: string; name: string; avatarUrl: string | null };
  store: { name: string; slug: string; logoUrl: string | null; isOfficial: boolean } | null;
  products: { product: { id: string; slug: string; name: string; basePrice: number; images: { url: string }[] } }[];
  comments: { id: string; body: string; user: { name: string } }[];
};

export const toPostView = (p: Raw): PostView => ({
  id: p.id, body: p.body, media: p.media, createdAt: p.createdAt.toISOString(), likeCount: p.likeCount, commentCount: p.commentCount, liked: p.liked,
  author: p.author, store: p.store,
  products: p.products.map(({ product: x }) => ({ id: x.id, slug: x.slug, name: x.name, basePrice: x.basePrice, image: x.images[0]?.url ?? null })),
  comments: p.comments.map((c) => ({ id: c.id, body: c.body, user: c.user.name })),
});
