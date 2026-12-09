import type { Metadata } from "next";
import { io } from "next/cache";
import { sellerPage } from "@/server/seller/page";
import { listCategoriesForSelect } from "@/server/seller/products";
import { PageHeader } from "@/components/common/primitives";
import { ProductEditor } from "@/components/seller/product-editor";
import { slugify } from "@/lib/slug";

export const metadata: Metadata = { title: "Add product" };

export default async function NewProductPage() {
  await io();
  const ctx = await sellerPage("products", "/seller/products/new");
  const categories = await listCategoriesForSelect();
  return (
    <div>
      <PageHeader title="Add product" back={{ href: "/seller/products", label: "Products" }} />
      <ProductEditor categories={categories} skuPrefix={slugify(ctx.store.name, 6).replace(/-/g, "").toUpperCase() || "SKU"} />
    </div>
  );
}
