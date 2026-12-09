import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { ExternalLink } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { getStoreProduct, listCategoriesForSelect } from "@/server/seller/products";
import { PageHeader } from "@/components/common/primitives";
import { ProductEditor } from "@/components/seller/product-editor";
import { Button } from "@/components/ui/button";
import { slugify } from "@/lib/slug";

export const metadata: Metadata = { title: "Edit product" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  await io();
  const { id } = await params;
  const ctx = await sellerPage("products", `/seller/products/${id}`);
  const [p, categories] = await Promise.all([getStoreProduct(ctx.store.id, id), listCategoriesForSelect()]);
  if (!p) notFound();
  return (
    <div>
      <PageHeader
        title="Edit product"
        back={{ href: "/seller/products", label: "Products" }}
        actions={p.status === "ACTIVE" ? <Button variant="outline" render={<Link href={`/product/${p.slug}`} target="_blank" />}><ExternalLink /> View live</Button> : undefined}
      />
      {p.status === "REJECTED" && p.rejectionReason && (
        <p className="mb-4 rounded-lg border border-sale/30 bg-sale/5 px-4 py-2 text-sm text-sale">Rejected: {p.rejectionReason} — fix the issue and publish again.</p>
      )}
      {p.status === "PENDING_REVIEW" && <p className="mb-4 rounded-lg border bg-rating/10 px-4 py-2 text-sm">This product is waiting for review. Edits you save now are included in the review.</p>}
      <ProductEditor
        categories={categories}
        skuPrefix={slugify(ctx.store.name, 6).replace(/-/g, "").toUpperCase() || "SKU"}
        initial={{
          id: p.id, status: p.status, name: p.name, description: p.description, categoryId: p.categoryId, brandName: p.brand?.name ?? "", condition: p.condition,
          images: p.images.map((i) => i.url), videoUrl: p.videoUrl ?? "", tags: p.tags, weightGrams: p.weightGrams, lengthCm: p.lengthCm, widthCm: p.widthCm, heightCm: p.heightCm,
          warranty: p.warranty ?? "", lowStockThreshold: p.lowStockThreshold, specs: p.specs.map((s) => ({ label: s.label, value: s.value })),
          options: p.options.map((o) => ({ name: o.name, values: o.values })),
          variants: p.variants.map((v) => ({ id: v.id, sku: v.sku, barcode: v.barcode, name: v.name, options: (v.options ?? {}) as Record<string, string>, price: v.price, compareAtPrice: v.compareAtPrice, stock: v.stock, isActive: v.isActive })),
        }}
      />
    </div>
  );
}
