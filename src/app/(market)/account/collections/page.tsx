import type { Metadata } from "next";
import Link from "next/link";
import { Bookmark, Globe, Lock } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { listCollections } from "@/server/social/service";
import { EmptyState, Img, PageHeader } from "@/components/common/primitives";
import { NewCollectionDialog } from "@/components/account/collection-forms";

export const metadata: Metadata = { title: "Collections" };

export default async function CollectionsPage() {
  const user = await requireUserPage("/account/collections");
  const cols = await listCollections(user.id);
  return (
    <div>
      <PageHeader title="Collections" description="Group products into themed lists and share them with friends." actions={<NewCollectionDialog />} />
      {cols.length === 0 ? (
        <EmptyState icon={Bookmark} title="No collections yet" description="Create a collection, then use “Collect” on any product page." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cols.map((c) => (
            <Link key={c.id} href={`/collections/${c.id}`} className="overflow-hidden rounded-xl border bg-card hover:border-primary">
              <div className="grid aspect-[2/1] grid-cols-4 gap-0.5 bg-muted">
                {c.items.map((i) => <Img key={i.productId} src={i.product.images[0]?.url} alt="" className="size-full" />)}
              </div>
              <div className="p-3 text-sm">
                <p className="flex items-center gap-1.5 font-medium">{c.isPublic ? <Globe className="size-3.5" /> : <Lock className="size-3.5" />}{c.title}</p>
                <p className="text-xs text-muted-foreground">{c._count.items} item(s)</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
