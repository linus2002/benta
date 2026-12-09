import type { Metadata } from "next";
import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { getCart } from "@/server/cart/service";
import { alsoBought, getRecommendations } from "@/server/catalog/service";
import { CartView } from "@/components/cart/cart-view";
import { EmptyState, PageHeader, SectionHeader } from "@/components/common/primitives";
import { ProductRail } from "@/components/product/product-card";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Cart", robots: { index: false } };

export default async function CartPage() {
  const user = await requireUserPage("/cart");
  const cart = await getCart(user.id);
  const inCart = [...new Set(cart.groups.flatMap((g) => g.lines.map((l) => l.productId)))];
  // Pair well with what's in the cart; otherwise personal picks.
  const [paired, personal] = await Promise.all([alsoBought(inCart, 12), getRecommendations(user.id, 12)]);
  const recs = (paired.length >= 4 ? paired : personal).filter((p) => !inCart.includes(p.id));
  return (
    <div className="container-page space-y-10 py-6">
      <div>
        <PageHeader title="Shopping cart" description={cart.count ? `${cart.count} item(s)` : undefined} />
        {cart.groups.length ? (
          <CartView groups={cart.groups} selectedSubtotal={cart.selectedSubtotal} selectedCount={cart.selectedCount} />
        ) : (
          <EmptyState icon={ShoppingCart} title="Your cart is empty" description="Discover deals from local sellers and add your favorites." action={<Link href="/" className={buttonVariants()}>Start shopping</Link>} />
        )}
      </div>
      {recs.length > 0 && (
        <section>
          <SectionHeader title={paired.length >= 4 ? "Frequently bought together" : "You might like"} />
          <ProductRail items={recs} />
        </section>
      )}
    </div>
  );
}
