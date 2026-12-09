import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/server/db";
import { Listing, type RawSearch } from "@/components/market/listing";
import { ProductGridSkeleton } from "@/components/product/product-card";
import { CategoryIcon } from "@/components/market/category-icon";
import { io } from "next/cache";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<RawSearch> };

async function load(slug: string) {
  return db.category.findFirst({
    where: { slug, isActive: true },
    include: { parent: true, children: { where: { isActive: true }, orderBy: { sortOrder: "asc" } } },
  });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await load((await params).slug);
  return { title: c?.name ?? "Category" };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  await io(); // request-time render (prices, flash sales, stock change constantly)
  const { slug } = await params;
  const raw = await searchParams;
  const cat = await load(slug);
  if (!cat) notFound();

  return (
    <div className="container-page py-6">
      <nav className="mb-3 text-sm text-muted-foreground" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-foreground">Home</Link>
        <span className="mx-1.5">/</span>
        <Link href="/categories" className="hover:text-foreground">Categories</Link>
        {cat.parent && (
          <>
            <span className="mx-1.5">/</span>
            <Link href={`/category/${cat.parent.slug}`} className="hover:text-foreground">{cat.parent.name}</Link>
          </>
        )}
      </nav>
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><CategoryIcon name={cat.icon} className="size-5" /></span>
        <h1 className="text-2xl font-semibold tracking-tight">{cat.name}</h1>
      </div>
      {cat.children.length > 0 && (
        <div className="scrollbar-none mb-6 flex gap-2 overflow-x-auto">
          {cat.children.map((c) => (
            <Link key={c.id} href={`/category/${c.slug}`} className="shrink-0 rounded-full border bg-card px-3.5 py-1.5 text-sm hover:border-primary hover:text-primary">
              {c.name}
            </Link>
          ))}
        </div>
      )}
      <Suspense key={JSON.stringify(raw)} fallback={<ProductGridSkeleton />}>
        <Listing basePath={`/category/${slug}`} raw={raw} fixed={{ category: slug }} />
      </Suspense>
    </div>
  );
}
