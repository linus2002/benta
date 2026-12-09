"use client";

import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import { ActionForm, Field, SubmitButton, fieldErrors } from "@/components/common/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { importProductsAction } from "@/server/actions/seller";

export function CsvImportForm({ sample }: { sample: string }) {
  const [result, setResult] = useState<{ created: number; errors: { row: number; message: string }[] } | null>(null);
  const download = () => {
    const url = URL.createObjectURL(new Blob([sample], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "products-template.csv" });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="space-y-4">
      <ActionForm action={importProductsAction} className="space-y-3 rounded-xl border bg-card p-5" successToast={false} onSuccess={setResult}>
        {(s) => (
          <>
            <Field label="CSV file" name="file" errors={fieldErrors(s)}>
              <Input id="file" name="file" type="file" accept=".csv,text/csv" required />
            </Field>
            <div className="flex gap-2">
              <SubmitButton pendingText="Importing…">Import</SubmitButton>
              <Button type="button" variant="outline" onClick={download}><Download /> Download template</Button>
            </div>
          </>
        )}
      </ActionForm>
      {result && (
        <section className="space-y-2 rounded-xl border bg-card p-5 text-sm" aria-live="polite">
          <p className="font-medium">{result.created} product{result.created === 1 ? "" : "s"} imported as drafts{result.errors.length ? `, ${result.errors.length} with errors` : ""}.</p>
          {result.errors.length > 0 && (
            <ul className="max-h-60 space-y-1 overflow-y-auto text-xs text-sale">
              {result.errors.map((e, i) => <li key={i}>Row {e.row}: {e.message}</li>)}
            </ul>
          )}
          {result.created > 0 && <Button render={<Link href="/seller/products?status=draft" />} size="sm">Review drafts</Button>}
        </section>
      )}
    </div>
  );
}
