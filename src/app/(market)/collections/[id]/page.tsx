import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Globe, Lock } from "lucide-react";
import { getCurrentUser } from "@/server/auth/session";
import { getCollection } from "@/server/social/service";
import { db } from "@/server/db";
import { productCardSelect, publicProductWhere, toCards } from "@/server/catalog/service";
import { EmptyState, PageHeader } from "@/components/common/primitives";
import { ProductGrid } from "@/components/product/product-card";
import { CopyButton } from "@/components/account/account-buttons";

export const metadata: Metadata = { title: "Collection" };

export default async function CollectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const c = await getCollection(id, user?.id ?? null);
  if (!c) notFound();
  const rows = await db.product.findMany({ where: { ...publicProductWhere, id: { in: c.items.map((i) => i.product.id) } }, select: productCardSelect });
  const cards = await toCards(rows);
  const url = `${process.env.APP_URL ?? ""}/collections/${c.id}`;
  return (
    <div className="container-page py-6">
      <PageHeader
        title={c.title}
        description={<span className="flex items-center gap-1.5">{c.isPublic ? <Globe className="size-3.5" /> : <Lock className="size-3.5" />}by {c.user.name}{c.description ? ` · ${c.description}` : ""}</span>}
        actions={c.isPublic && <CopyButton text={url} label="Copy link" />}
      />
      {cards.length ? <ProductGrid items={cards} /> : <EmptyState title="This collection is empty" />}
    </div>
  );
}
