import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, ShieldCheck } from "lucide-react";
import { getProductsForCompare } from "@/server/catalog/service";
import { flashPrice } from "@/server/promotions/pricing";
import { EmptyState, Img, PageHeader, Price, Stars } from "@/components/common/primitives";
import { RemoveFromCompare, RestoreCompare } from "@/components/product/compare-client";
import { buttonVariants } from "@/components/ui/button";
import { io } from "next/cache";

export const metadata: Metadata = { title: "Compare products" };

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ ids?: string }> }) {
  await io(); // request-time render (prices, flash sales, stock change constantly)
  const { ids: raw } = await searchParams;
  if (raw === undefined) return <div className="container-page py-6"><RestoreCompare /></div>;
  const ids = raw.split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9]{10,40}$/i.test(s)).slice(0, 4);
  const products = ids.length ? await getProductsForCompare(ids) : [];

  if (products.length === 0)
    return (
      <div className="container-page py-6">
        <PageHeader title="Compare products" />
        <EmptyState title="Nothing to compare yet" description="Open any product and tap “Compare” to add it here. You can compare up to 4 products." action={<Link href="/" className={buttonVariants()}>Browse products</Link>} />
      </div>
    );

  const specNames = [...new Set(products.flatMap((p) => p.specs.map((s) => s.label)))];
  const rows: [string, (p: (typeof products)[number]) => React.ReactNode][] = [
    ["Price", (p) => {
      const min = Math.min(...p.variants.map((v) => v.price));
      return p.flash ? <Price value={flashPrice(min, p.flash.discountBps)} compareAt={min} /> : <Price value={min} compareAt={p.compareAtPrice} />;
    }],
    ["Rating", (p) => p.ratingCount ? <span className="flex items-center gap-1"><Stars value={p.rating} size={12} /> {p.rating.toFixed(1)} ({p.ratingCount})</span> : "—"],
    ["Sold", (p) => p.soldCount.toLocaleString()],
    ["Brand", (p) => p.brand?.name ?? "—"],
    ["Condition", (p) => p.condition.replaceAll("_", " ").toLowerCase()],
    ["Warranty", (p) => p.warranty ?? "—"],
    ["In stock", (p) => p.variants.some((v) => v.stock > 0) ? "Yes" : "No"],
    ["Authenticity", (p) => p.authenticity?.status === "VERIFIED" ? <span className="flex items-center gap-1 text-success"><ShieldCheck className="size-4" /> Verified</span> : "—"],
    ["Seller", (p) => <Link href={`/store/${p.store.slug}`} className="flex items-center gap-1 text-primary hover:underline">{p.store.name}{p.store.isOfficial && <BadgeCheck className="size-3.5" />}</Link>],
    ["Seller rating", (p) => `${p.store.rating.toFixed(1)} (${p.store.ratingCount})`],
    ["Ships from", (p) => [p.store.city, p.store.province].filter(Boolean).join(", ") || "—"],
    ...specNames.map((n) => [n, (p: (typeof products)[number]) => p.specs.find((s) => s.label === n)?.value ?? "—"] as [string, (p: (typeof products)[number]) => React.ReactNode]),
  ];
  const presentIds = products.map((p) => p.id);

  return (
    <div className="container-page py-6">
      <PageHeader title="Compare products" description={`${products.length} of 4 products`} />
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="border-b">
              <th className="w-40 p-3" />
              {products.map((p) => (
                <th key={p.id} className="p-3 text-left align-top font-normal">
                  <div className="flex justify-end"><RemoveFromCompare id={p.id} ids={presentIds} /></div>
                  <Link href={`/product/${p.slug}`} className="block space-y-2 hover:text-primary">
                    <Img src={p.images[0]?.url} alt={p.name} className="aspect-square w-full max-w-40 rounded-lg" />
                    <span className="line-clamp-2 font-medium">{p.name}</span>
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, render]) => (
              <tr key={label} className="border-b last:border-0 even:bg-muted/30">
                <th scope="row" className="p-3 text-left font-medium text-muted-foreground">{label}</th>
                {products.map((p) => <td key={p.id} className="p-3 align-top">{render(p)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
