import type { Metadata } from "next";
import Link from "next/link";
import { Heart } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { getWishlist } from "@/server/engagement/service";
import { EmptyState, PageHeader } from "@/components/common/primitives";
import { ProductGrid } from "@/components/product/product-card";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Wishlist" };

export default async function WishlistPage() {
  const user = await requireUserPage("/account/wishlist");
  const items = await getWishlist(user.id);
  return (
    <div>
      <PageHeader title="Wishlist" description={`${items.length} saved item(s). We'll let you know when they're back in stock.`} />
      {items.length ? (
        <ProductGrid items={items} className="lg:grid-cols-4 xl:grid-cols-5" />
      ) : (
        <EmptyState icon={Heart} title="No saved items" description="Tap “Save” on any product to keep it here." action={<Link href="/" className={buttonVariants()}>Discover products</Link>} />
      )}
    </div>
  );
}
