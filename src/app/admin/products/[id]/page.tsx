import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { ExternalLink } from "lucide-react";
import { requireAdminPage } from "@/server/auth/guards";
import { getProductAdmin } from "@/server/admin/ops";
import { Img, KeyValue, PageHeader, StatusPill } from "@/components/common/primitives";
import { ActionButton } from "@/components/common/client";
import { ReasonButton } from "@/components/admin/admin-ui";
import { Button } from "@/components/ui/button";
import { reviewProductAction } from "@/server/actions/admin";
import { peso } from "@/lib/money";

export const metadata: Metadata = { title: "Product review" };

export default async function ProductReview({ params }: { params: Promise<{ id: string }> }) {
  await io();
  await requireAdminPage("catalog.moderate");
  const { id } = await params;
  const p = await getProductAdmin(id);
  if (!p) notFound();
  return (
    <div className="space-y-4">
      <PageHeader title={p.name} description={<>by <Link href={`/admin/sellers/${p.store.id}`} className="hover:underline">{p.store.name}</Link> ({p.store.status.toLowerCase()}) · {p.category.name}</>} back={{ href: "/admin/products", label: "Products" }} actions={
        <>
          <StatusPill tone={p.status === "ACTIVE" ? "green" : p.status === "PENDING_REVIEW" ? "amber" : p.status === "REJECTED" ? "red" : "gray"}>{p.status.toLowerCase().replace("_", " ")}</StatusPill>
          {(p.status === "PENDING_REVIEW" || p.status === "REJECTED") && <ActionButton size="sm" action={reviewProductAction.bind(null, p.id, "approve", "")}>Approve</ActionButton>}
          {p.status === "PENDING_REVIEW" && <ReasonButton variant="destructive" label="Reject" title="What needs fixing?" description="The seller sees this on the product page and can resubmit." confirmLabel="Reject" action={reviewProductAction.bind(null, p.id, "reject")} presets={["Photos are low quality or watermarked", "Description is misleading or incomplete", "Wrong category", "Prohibited / restricted item", "Price looks like a placeholder"]} />}
          {p.status === "ACTIVE" && <ReasonButton variant="destructive" label="Take down" title="Take this listing down?" confirmLabel="Take down" action={reviewProductAction.bind(null, p.id, "takedown")} presets={["Counterfeit reported", "Prohibited item", "Intellectual property complaint"]} />}
          {p.status === "ACTIVE" && <Button size="sm" variant="outline" render={<Link href={`/product/${p.slug}`} target="_blank" />}><ExternalLink /> View</Button>}
        </>
      } />
      {p.rejectionReason && p.status === "REJECTED" && <p className="rounded-lg bg-sale/10 px-3 py-2 text-sm text-sale">Rejection reason: {p.rejectionReason}</p>}
      {p.category.requiresAuthenticity && <p className="rounded-lg bg-rating/15 px-3 py-2 text-sm text-amber-800">This category requires proof of authenticity. {p.authenticity ? `Record on file: ${p.authenticity.status.toLowerCase()}.` : "No authenticity record submitted."}</p>}
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          <section className="rounded-xl border bg-card p-4">
            <div className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-5">{p.images.map((i) => <a key={i.id} href={i.url} target="_blank" rel="noopener noreferrer"><Img src={i.url} alt="" className="aspect-square w-full rounded-lg" /></a>)}</div>
            <p className="text-sm whitespace-pre-line">{p.description}</p>
          </section>
          <section className="rounded-xl border bg-card">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">Variants</h2>
            <ul className="divide-y text-sm">{p.variants.map((v) => <li key={v.id} className="flex justify-between gap-2 px-4 py-2"><span>{v.name} <span className="font-mono text-xs text-muted-foreground">{v.sku}</span></span><span className="tabular-nums">{peso(v.price)} · {v.stock} in stock{!v.isActive && " · inactive"}</span></li>)}</ul>
          </section>
        </div>
        <section className="rounded-xl border bg-card p-4 self-start">
          <KeyValue items={[
            ["Brand", p.brand?.name ?? "—"], ["Condition", p.condition.toLowerCase().replaceAll("_", " ")], ["Price", `${peso(p.basePrice)}${p.compareAtPrice ? ` (was ${peso(p.compareAtPrice)})` : ""}`],
            ["Weight", `${p.weightGrams} g`], ["Warranty", p.warranty ?? "—"], ["Tags", p.tags.join(", ") || "—"],
            ...p.specs.map((s) => [s.label, s.value] as [string, string]),
          ]} />
        </section>
      </div>
    </div>
  );
}
