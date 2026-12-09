import type { Metadata } from "next";
import { Suspense } from "react";
import { Listing, type RawSearch } from "@/components/market/listing";
import { ProductGridSkeleton } from "@/components/product/product-card";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { io } from "next/cache";

type Props = { searchParams: Promise<RawSearch> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { q } = await searchParams;
  const term = Array.isArray(q) ? q[0] : q;
  return { title: term ? `Search: ${term}` : "Search", robots: { index: false, follow: true } };
}

export default async function SearchPage({ searchParams }: Props) {
  await io(); // request-time render (prices, flash sales, stock change constantly)
  const raw = await searchParams;
  const q = (Array.isArray(raw.q) ? raw.q[0] : raw.q)?.trim();
  const user = await getCurrentUser();
  // Record search history for personalisation (first page only, deduplicated by recency).
  if (user && q && !raw.page) {
    const last = await db.searchHistory.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { query: true } });
    if (last?.query.toLowerCase() !== q.toLowerCase()) await db.searchHistory.create({ data: { userId: user.id, query: q.slice(0, 100) } });
  }
  return (
    <div className="container-page py-6">
      <h1 className="sr-only">Search results</h1>
      <Suspense key={JSON.stringify(raw)} fallback={<ProductGridSkeleton />}>
        <Listing basePath="/search" raw={raw} />
      </Suspense>
    </div>
  );
}
