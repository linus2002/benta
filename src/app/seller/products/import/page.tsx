import type { Metadata } from "next";
import { io } from "next/cache";
import { sellerPage } from "@/server/seller/page";
import { CSV_COLUMNS, listCategoriesForSelect } from "@/server/seller/products";
import { PageHeader } from "@/components/common/primitives";
import { CsvImportForm } from "@/components/seller/csv-import";

export const metadata: Metadata = { title: "Import products" };

const SAMPLE = [
  CSV_COLUMNS.join(","),
  `Cotton Crew Tee,"Soft 100% cotton tee, regular fit",fashion,349,449,20,TEE-BLK-M,,Black / M,200,NEW,Kalye,tee;cotton,`,
  `Cotton Crew Tee,"Soft 100% cotton tee, regular fit",fashion,349,449,15,TEE-BLK-L,,Black / L,200,NEW,Kalye,tee;cotton,`,
].join("\n");

export default async function ImportPage() {
  await io();
  await sellerPage("products", "/seller/products/import");
  const categories = await listCategoriesForSelect();
  return (
    <div className="max-w-3xl space-y-4">
      <PageHeader title="Import products from CSV" back={{ href: "/seller/products", label: "Products" }} />
      <section className="space-y-2 rounded-xl border bg-card p-5 text-sm">
        <h2 className="font-semibold">File format</h2>
        <p>One row per variant. Rows with the same <code>name</code> become variants of one product. Imported products are saved as <b>drafts</b> so you can add photos and review them before publishing.</p>
        <p>Required columns: <code>name, category, price, stock, sku</code>. Optional: {CSV_COLUMNS.filter((c) => !["name", "category", "price", "stock", "sku"].includes(c)).map((c) => <code key={c} className="mr-1">{c}</code>)}</p>
        <ul className="list-disc pl-5 text-muted-foreground">
          <li>Prices are in pesos (e.g. <code>349</code> or <code>1,299.50</code>).</li>
          <li><code>category</code> is the category slug or name.</li>
          <li><code>condition</code>: NEW, USED_LIKE_NEW, USED_GOOD or USED_FAIR. <code>tags</code> are separated by <code>;</code>.</li>
          <li>Up to 500 rows / 2 MB per file.</li>
        </ul>
        <details>
          <summary className="cursor-pointer text-primary">Category list ({categories.length})</summary>
          <p className="mt-2 text-xs text-muted-foreground">{categories.map((c) => c.label).join(" · ")}</p>
        </details>
      </section>
      <CsvImportForm sample={SAMPLE} />
    </div>
  );
}
