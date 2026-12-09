"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { PackageCheck, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { arrangeShipmentsAction } from "@/server/actions/seller";

/**
 * Bulk actions for the seller orders list. Row checkboxes live in the server-rendered
 * list and join this form through the `form="bulk-orders"` attribute.
 */
export function BulkOrdersBar({ mode }: { mode: "process" | "ready" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [report, setReport] = useState<{ ok: boolean; message: string }[] | null>(null);

  const selected = (form: HTMLFormElement) => new FormData(form).getAll("ids").map(String);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const ids = selected(e.currentTarget);
    if (!ids.length) return void toast.error("Select at least one order.");
    if (mode === "ready") return router.push(`/seller/orders/waybills?ids=${ids.join(",")}`);
    start(async () => {
      const r = await arrangeShipmentsAction(ids);
      if (!r.ok) return void toast.error(r.error);
      const done = r.data.filter((x) => x.ok).length;
      if (done) toast.success(`${done} order${done === 1 ? "" : "s"} booked. Print the waybills from Ready to ship.`);
      setReport(r.data.filter((x) => !x.ok));
      router.refresh();
    });
  }

  return (
    <form id="bulk-orders" onSubmit={onSubmit} className="mb-3 space-y-2 rounded-xl border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            onChange={(e) => document.querySelectorAll<HTMLInputElement>('input[form="bulk-orders"][name="ids"]').forEach((c) => (c.checked = e.currentTarget.checked))}
          />
          Select all on this page
        </label>
        <Button type="submit" size="sm" className="ml-auto" disabled={pending}>
          {mode === "process" ? <><PackageCheck /> {pending ? "Booking…" : "Arrange shipment for selected"}</> : <><Printer /> Print waybills for selected</>}
        </Button>
      </div>
      {mode === "process" && <p className="text-xs text-muted-foreground">Works for couriers with one-click booking. Orders that need a typed tracking number are skipped and listed here.</p>}
      {report && report.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-sale">{report.map((r) => <li key={r.message}>{r.message}</li>)}</ul>
      )}
    </form>
  );
}
