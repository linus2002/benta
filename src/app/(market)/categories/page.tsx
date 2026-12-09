import type { Metadata } from "next";
import Link from "next/link";
import { getCategoriesTree } from "@/server/catalog/service";
import { CategoryIcon } from "@/components/market/category-icon";
import { PageHeader } from "@/components/common/primitives";
import { io } from "next/cache";

export const metadata: Metadata = { title: "All categories" };

export default async function CategoriesPage() {
  await io(); // request-time render (prices, flash sales, stock change constantly)
  const tree = await getCategoriesTree();
  return (
    <div className="container-page py-6">
      <PageHeader title="All categories" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tree.map((c) => (
          <div key={c.id} className="rounded-xl border bg-card p-4">
            <Link href={`/category/${c.slug}`} className="flex items-center gap-3 font-medium hover:text-primary">
              <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><CategoryIcon name={c.icon} className="size-5" /></span>
              {c.name}
            </Link>
            {c.children.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {c.children.map((s) => (
                  <li key={s.id}>
                    <Link href={`/category/${s.slug}`} className="inline-block rounded-full bg-muted px-2.5 py-1 text-xs hover:bg-primary/10 hover:text-primary">{s.name}</Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
