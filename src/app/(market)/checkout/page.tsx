import type { Metadata } from "next";
import { requireUserPage } from "@/server/auth/guards";
import { db } from "@/server/db";
import { CheckoutView } from "@/components/cart/checkout-view";
import { PageHeader } from "@/components/common/primitives";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default async function CheckoutPage() {
  const user = await requireUserPage("/checkout");
  const addresses = await db.address.findMany({
    where: { userId: user.id },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    select: { id: true, label: true, recipient: true, phone: true, line1: true, line2: true, barangay: true, city: true, province: true, region: true, postalCode: true, isDefault: true },
  });
  const sandbox = (process.env.PAYMENTS_PROVIDER ?? "sandbox") === "sandbox";
  return (
    <div className="container-page py-6">
      <PageHeader title="Checkout" back={{ href: "/cart", label: "Back to cart" }} />
      <CheckoutView addresses={addresses} initialAddressId={addresses[0]?.id ?? null} sandbox={sandbox} />
    </div>
  );
}
