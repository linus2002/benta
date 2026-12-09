import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { getPost } from "@/server/social/service";
import { getCurrentUser } from "@/server/auth/session";
import { PageHeader } from "@/components/common/primitives";
import { PostCard } from "@/components/feed/post-card";
import { toPostView } from "../serialize";

export const metadata: Metadata = { title: "Post" };

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const { id } = await params;
  const user = await getCurrentUser();
  const post = await getPost(user?.id ?? null, id);
  if (!post) notFound();
  return (
    <div className="container-page max-w-2xl py-6">
      <PageHeader title="Post" back={{ href: "/feed", label: "Feed" }} />
      <PostCard post={toPostView(post)} meId={user?.id ?? null} isAdmin={user?.roles.includes("ADMIN")} full />
    </div>
  );
}
