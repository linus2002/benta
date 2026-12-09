"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { MediaUploader } from "@/components/common/uploader";
import { NativeSelect } from "@/components/common/primitives";
import { saveProductAction } from "@/server/actions/seller";
import { cn } from "@/lib/utils";

type Variant = { key: string; id?: string; sku: string; barcode: string; name: string; options: Record<string, string>; price: string; compareAtPrice: string; stock: string; isActive: boolean };
type Option = { name: string; values: string };
export type ProductEditorInitial = {
  id: string; status: string; name: string; description: string; categoryId: string; brandName: string; condition: string; images: string[]; videoUrl: string;
  tags: string[]; weightGrams: number; lengthCm: number | null; widthCm: number | null; heightCm: number | null; warranty: string; lowStockThreshold: number;
  specs: { label: string; value: string }[]; options: { name: string; values: string[] }[];
  variants: { id: string; sku: string; barcode: string | null; name: string; options: Record<string, string>; price: number; compareAtPrice: number | null; stock: number; isActive: boolean }[];
};

const CONDITIONS = [["NEW", "Brand new"], ["USED_LIKE_NEW", "Used – like new"], ["USED_GOOD", "Used – good"], ["USED_FAIR", "Used – fair"]] as const;
const toPesos = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(/\.00$/, ""));
const toCents = (s: string) => (s.trim() === "" ? null : Math.round(parseFloat(s) * 100));
const keyOf = (o: Record<string, string>) => Object.entries(o).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("|") || "default";
const splitValues = (s: string) => [...new Set(s.split(",").map((v) => v.trim()).filter(Boolean))];

function combos(options: Option[]): Record<string, string>[] {
  const opts = options.map((o) => ({ name: o.name.trim(), values: splitValues(o.values) })).filter((o) => o.name && o.values.length);
  return opts.reduce<Record<string, string>[]>((acc, o) => acc.flatMap((c) => o.values.map((v) => ({ ...c, [o.name]: v }))), [{}]);
}

function Section({ title, children, hint }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5">
      <div><h2 className="font-semibold">{title}</h2>{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>
      {children}
    </section>
  );
}

function F({ label, error, hint, children, className }: { label: string; error?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label className="text-sm">{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive" role="alert">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function ProductEditor({ initial, categories, skuPrefix }: { initial?: ProductEditorInitial; categories: { id: string; label: string }[]; skuPrefix: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [brandName, setBrandName] = useState(initial?.brandName ?? "");
  const [condition, setCondition] = useState(initial?.condition ?? "NEW");
  const [images, setImages] = useState<string[]>(initial?.images ?? []);
  const [videoUrl, setVideoUrl] = useState(initial?.videoUrl ?? "");
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [weight, setWeight] = useState(String(initial?.weightGrams ?? 500));
  const [dims, setDims] = useState({ l: initial?.lengthCm?.toString() ?? "", w: initial?.widthCm?.toString() ?? "", h: initial?.heightCm?.toString() ?? "" });
  const [warranty, setWarranty] = useState(initial?.warranty ?? "");
  const [lowStock, setLowStock] = useState(String(initial?.lowStockThreshold ?? 5));
  const [specs, setSpecs] = useState(initial?.specs.length ? initial.specs : [{ label: "", value: "" }]);
  const [options, setOptions] = useState<Option[]>(initial?.options.map((o) => ({ name: o.name, values: o.values.join(", ") })) ?? []);
  const [variants, setVariants] = useState<Variant[]>(() =>
    initial?.variants.length
      ? initial.variants.map((v) => ({ key: keyOf(v.options), id: v.id, sku: v.sku, barcode: v.barcode ?? "", name: v.name, options: v.options, price: toPesos(v.price), compareAtPrice: toPesos(v.compareAtPrice), stock: String(v.stock), isActive: v.isActive }))
      : [{ key: "default", sku: `${skuPrefix}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`, barcode: "", name: "Default", options: {}, price: "", compareAtPrice: "", stock: "0", isActive: true }],
  );
  const [bulk, setBulk] = useState({ price: "", stock: "" });

  const err = (k: string) => errors[k]?.[0];

  /** Rebuild the variant grid from options, keeping rows (and ids/prices/stock) whose option combo still exists. */
  const applyOptions = (next: Option[]) => {
    setOptions(next);
    const list = combos(next);
    setVariants((prev) => {
      const byKey = new Map(prev.map((v) => [v.key, v]));
      const template = prev[0];
      const rows = list.map((o) => {
        const key = keyOf(o);
        const name = Object.values(o).join(" / ") || "Default";
        const hit = byKey.get(key) ?? (list.length === 1 && Object.keys(o).length === 0 ? prev.find((v) => v.key === "default") : undefined);
        return hit
          ? { ...hit, key, name, options: o }
          : { key, sku: `${skuPrefix}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`, barcode: "", name, options: o, price: template?.price ?? "", compareAtPrice: "", stock: "0", isActive: true };
      });
      // Rows that no longer match any combo but were ordered before stay (deactivated) so history is preserved server-side.
      const dropped = prev.filter((v) => v.id && !rows.some((r) => r.key === v.key)).map((v) => ({ ...v, isActive: false }));
      return [...rows, ...dropped];
    });
  };

  const setV = (key: string, patch: Partial<Variant>) => setVariants((vs) => vs.map((v) => (v.key === key ? { ...v, ...patch } : v)));

  const lowestPrice = useMemo(() => {
    const ps = variants.filter((v) => v.isActive).map((v) => parseFloat(v.price)).filter((n) => Number.isFinite(n));
    return ps.length ? Math.min(...ps) : null;
  }, [variants]);

  const submit = (publish: boolean) => {
    const num = (s: string) => (s.trim() ? parseInt(s, 10) : null);
    const payload = {
      name, description, categoryId, brandName: brandName || null, condition: condition as "NEW", images, videoUrl: videoUrl || null,
      tags: tags.split(",").map((t) => t.trim()).filter(Boolean), weightGrams: parseInt(weight, 10) || 0,
      lengthCm: num(dims.l), widthCm: num(dims.w), heightCm: num(dims.h), warranty: warranty || null, lowStockThreshold: parseInt(lowStock, 10) || 0,
      specs: specs.filter((s) => s.label.trim() || s.value.trim()),
      options: options.map((o) => ({ name: o.name.trim(), values: splitValues(o.values) })).filter((o) => o.name && o.values.length),
      variants: variants.map((v) => ({ id: v.id, sku: v.sku, barcode: v.barcode || null, name: v.name, options: v.options, price: toCents(v.price) ?? 0, compareAtPrice: toCents(v.compareAtPrice), stock: parseInt(v.stock, 10) || 0, isActive: v.isActive })),
    };
    start(async () => {
      const r = await saveProductAction(initial?.id ?? null, payload, publish);
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      toast.success(publish ? (r.data.status === "ACTIVE" ? "Product is live" : "Submitted for review") : "Draft saved");
      if (!initial) router.replace(`/seller/products/${r.data.id}`);
      else router.refresh();
    });
  };

  return (
    <div className="space-y-4 pb-24">
      <Section title="Basic information">
        <F label="Product name" error={err("name")} hint={`${name.length}/150`}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={150} placeholder="Brand + product + key feature, e.g. Mabuhay Buds Pro ANC Wireless Earbuds" />
        </F>
        <div className="grid gap-4 sm:grid-cols-3">
          <F label="Category" error={err("categoryId")} className="sm:col-span-2">
            <NativeSelect value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Choose a category…</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </NativeSelect>
          </F>
          <F label="Condition">
            <NativeSelect value={condition} onChange={(e) => setCondition(e.target.value)}>
              {CONDITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </NativeSelect>
          </F>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <F label="Brand (optional)"><Input value={brandName} onChange={(e) => setBrandName(e.target.value)} maxLength={60} placeholder="No brand" /></F>
          <F label="Search tags" hint="Comma-separated, up to 15"><Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="earbuds, bluetooth, anc" /></F>
        </div>
        <F label="Description" error={err("description")} hint={`${description.length}/5000 · Include materials, sizes, what's in the box.`}>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={7} maxLength={5000} />
        </F>
      </Section>

      <Section title="Media" hint="Up to 9 photos. The first photo is the cover. Square photos at least 800×800 look best.">
        <MediaUploader name="images" folder="products" max={9} initial={images} onChange={setImages} />
        {err("images") && <p className="text-xs text-destructive" role="alert">{err("images")}</p>}
        <F label="Video URL (optional)" hint="MP4 link or uploaded video URL"><Input value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://…" /></F>
      </Section>

      <Section title="Variations" hint="Add up to 3 options (e.g. Color, Size). Each combination becomes a variant with its own SKU, price and stock.">
        {options.map((o, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[180px_1fr_auto]">
            <Input value={o.name} onChange={(e) => applyOptions(options.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="Option name (Color)" aria-label="Option name" />
            <Input value={o.values} onChange={(e) => applyOptions(options.map((x, j) => (j === i ? { ...x, values: e.target.value } : x)))} placeholder="Values, comma-separated (Black, White)" aria-label="Option values" />
            <Button type="button" variant="ghost" size="icon" aria-label="Remove option" onClick={() => applyOptions(options.filter((_, j) => j !== i))}><Trash2 /></Button>
          </div>
        ))}
        {options.length < 3 && <Button type="button" variant="outline" size="sm" onClick={() => setOptions([...options, { name: "", values: "" }])}><Plus /> Add option</Button>}

        {variants.length > 1 && (
          <div className="flex flex-wrap items-end gap-2 rounded-lg bg-muted/50 p-3">
            <span className="text-xs text-muted-foreground">Apply to all:</span>
            <Input className="h-8 w-28" value={bulk.price} onChange={(e) => setBulk({ ...bulk, price: e.target.value })} placeholder="Price ₱" inputMode="decimal" aria-label="Bulk price" />
            <Input className="h-8 w-24" value={bulk.stock} onChange={(e) => setBulk({ ...bulk, stock: e.target.value })} placeholder="Stock" inputMode="numeric" aria-label="Bulk stock" />
            <Button type="button" size="sm" variant="secondary" onClick={() => setVariants((vs) => vs.map((v) => ({ ...v, ...(bulk.price ? { price: bulk.price } : {}), ...(bulk.stock ? { stock: bulk.stock } : {}) })))}>Apply</Button>
          </div>
        )}
        {err("variants") && <p className="text-xs text-destructive" role="alert">{err("variants")}</p>}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="pb-2">Variant</th><th className="pb-2">Price (₱)</th><th className="pb-2">Was (₱)</th><th className="pb-2">Stock</th><th className="pb-2">SKU</th><th className="pb-2">Barcode</th><th className="pb-2">Active</th></tr>
            </thead>
            <tbody>
              {variants.map((v) => (
                <tr key={v.key} className={cn(!v.isActive && "opacity-60")}>
                  <td className="py-1 pr-2 font-medium">{v.name}</td>
                  <td className="py-1 pr-2"><Input className="h-8 w-28" value={v.price} onChange={(e) => setV(v.key, { price: e.target.value })} inputMode="decimal" aria-label={`${v.name} price`} /></td>
                  <td className="py-1 pr-2"><Input className="h-8 w-28" value={v.compareAtPrice} onChange={(e) => setV(v.key, { compareAtPrice: e.target.value })} inputMode="decimal" placeholder="—" aria-label={`${v.name} original price`} /></td>
                  <td className="py-1 pr-2"><Input className="h-8 w-20" value={v.stock} onChange={(e) => setV(v.key, { stock: e.target.value })} inputMode="numeric" aria-label={`${v.name} stock`} /></td>
                  <td className="py-1 pr-2"><Input className="h-8 w-36 font-mono" value={v.sku} onChange={(e) => setV(v.key, { sku: e.target.value.toUpperCase() })} aria-label={`${v.name} SKU`} /></td>
                  <td className="py-1 pr-2"><Input className="h-8 w-36 font-mono" value={v.barcode} onChange={(e) => setV(v.key, { barcode: e.target.value })} placeholder="EAN/UPC" aria-label={`${v.name} barcode`} /></td>
                  <td className="py-1"><Switch checked={v.isActive} onCheckedChange={(c) => setV(v.key, { isActive: !!c })} aria-label={`${v.name} active`} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {lowestPrice != null && <p className="text-xs text-muted-foreground">Listed from ₱{lowestPrice.toLocaleString("en-PH")}.</p>}
      </Section>

      <Section title="Specifications" hint="Shown as a table on the product page and used in product comparison.">
        {specs.map((s, i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[200px_1fr_auto]">
            <Input value={s.label} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="Label (Battery life)" aria-label="Spec label" />
            <Input value={s.value} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} placeholder="Value (30 hours)" aria-label="Spec value" />
            <Button type="button" variant="ghost" size="icon" aria-label="Remove spec" onClick={() => setSpecs(specs.filter((_, j) => j !== i))}><Trash2 /></Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={() => setSpecs([...specs, { label: "", value: "" }])}><Plus /> Add spec</Button>
      </Section>

      <Section title="Shipping & inventory">
        <div className="grid gap-4 sm:grid-cols-4">
          <F label="Weight (g)" error={err("weightGrams")} hint="Packed weight"><Input value={weight} onChange={(e) => setWeight(e.target.value)} inputMode="numeric" /></F>
          <F label="Length (cm)"><Input value={dims.l} onChange={(e) => setDims({ ...dims, l: e.target.value })} inputMode="numeric" /></F>
          <F label="Width (cm)"><Input value={dims.w} onChange={(e) => setDims({ ...dims, w: e.target.value })} inputMode="numeric" /></F>
          <F label="Height (cm)"><Input value={dims.h} onChange={(e) => setDims({ ...dims, h: e.target.value })} inputMode="numeric" /></F>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <F label="Warranty (optional)"><Input value={warranty} onChange={(e) => setWarranty(e.target.value)} placeholder="e.g. 1 year local supplier warranty" /></F>
          <F label="Low-stock alert at" hint="We'll notify you when a variant drops to this"><Input value={lowStock} onChange={(e) => setLowStock(e.target.value)} inputMode="numeric" /></F>
        </div>
      </Section>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] items-center justify-end gap-2 px-4 py-3">
          {initial && <span className="mr-auto text-sm text-muted-foreground">Status: {initial.status.replace("_", " ").toLowerCase()}</span>}
          <Button variant="outline" disabled={pending} onClick={() => submit(false)}>{pending && <Loader2 className="animate-spin" />} {initial?.status === "ACTIVE" ? "Save changes" : "Save draft"}</Button>
          {initial?.status !== "ACTIVE" && <Button disabled={pending} onClick={() => submit(true)}>{pending && <Loader2 className="animate-spin" />} Save & publish</Button>}
        </div>
      </div>
    </div>
  );
}
