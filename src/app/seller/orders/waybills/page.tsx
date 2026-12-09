import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { sellerPage } from "@/server/seller/page";
import { db } from "@/server/db";
import { PageHeader, EmptyState } from "@/components/common/primitives";
import { PrintButton } from "@/components/common/print-button";
import { Barcode } from "@/components/common/barcode";
import { buttonVariants } from "@/components/ui/button";
import { PAYMENT_METHOD_LABEL } from "@/lib/integrations/payments/types";
import { peso } from "@/lib/money";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Waybills" };

type Addr = { recipient?: string; phone?: string; line1?: string; line2?: string | null; barangay?: string; city?: string; province?: string; postalCode?: string };

/** Printable 4×6" shipping labels for one or many orders: /seller/orders/waybills?ids=a,b,c */
export default async function WaybillsPage({ searchParams }: { searchParams: Promise<{ ids?: string }> }) {
  await io();
  const { ids = "" } = await searchParams;
  const ctx = await sellerPage("orders", `/seller/orders/waybills?ids=${ids}`);
  const list = ids.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 100);
  const orders = list.length
    ? await db.order.findMany({
        where: { id: { in: list }, storeId: ctx.store.id, shipment: { isNot: null } },
        orderBy: { createdAt: "asc" },
        include: {
          shipment: true,
          checkout: { select: { shippingAddress: true, paymentMethod: true } },
          items: { select: { productName: true, variantName: true, quantity: true } },
          store: { select: { name: true, businessAddress: true, city: true, province: true, owner: { select: { phone: true } } } },
        },
      })
    : [];
  const missing = list.length - orders.length;

  return (
    <div className="space-y-4">
      <div className="print:hidden">
        <PageHeader title="Waybills" description={`${orders.length} label${orders.length === 1 ? "" : "s"}. Print on 4×6" label paper or A6, one per page.`} back={{ href: "/seller/orders", label: "Orders" }} actions={orders.length ? <PrintButton label="Print waybills" /> : null} />
        {missing > 0 && <p className="rounded-lg bg-muted p-3 text-sm">{missing} selected order{missing === 1 ? " has" : "s have"} no shipment yet. Arrange shipment first to get a tracking number.</p>}
      </div>
      {orders.length === 0 ? (
        <EmptyState title="Nothing to print" description="Select orders that are ready to ship, then choose Print waybills." action={<Link href="/seller/orders?status=READY_TO_SHIP" className={buttonVariants({ variant: "outline" })}>Ready to ship orders</Link>} />
      ) : (
        <div className="grid gap-4 print:block">
          {orders.map((o) => {
            const to = (o.checkout.shippingAddress ?? {}) as Addr;
            const cod = o.checkout.paymentMethod === "COD";
            const tracking = o.shipment!.trackingNumber;
            return (
              <article key={o.id} className="mx-auto w-full max-w-[4in] break-after-page space-y-2 border-2 border-black bg-white p-3 font-mono text-[11px] leading-tight text-black print:mx-0 print:max-w-none print:border-black">
                <header className="flex items-center justify-between border-b-2 border-black pb-1">
                  <span className="text-sm font-bold">{o.shipment!.courierCode}</span>
                  <span>{o.shippingOption.replace("_", " ")}</span>
                </header>
                <div className="flex flex-col items-center gap-0.5">
                  <Barcode value={tracking} className="h-14 w-full" />
                  <span className="text-sm font-bold tracking-wider">{tracking}</span>
                </div>
                <section className="border-t border-black pt-1">
                  <p className="font-bold">TO: {to.recipient} · {to.phone}</p>
                  <p>{[to.line1, to.line2, to.barangay].filter(Boolean).join(", ")}</p>
                  <p className="font-bold">{[to.city, to.province, to.postalCode].filter(Boolean).join(", ")}</p>
                </section>
                <section className="border-t border-black pt-1">
                  <p>FROM: {o.store.name}{o.store.owner.phone ? ` · ${o.store.owner.phone}` : ""}</p>
                  <p>{[o.store.businessAddress, o.store.city, o.store.province].filter(Boolean).join(", ")}</p>
                </section>
                <section className={cod ? "border-2 border-black p-1 text-center text-base font-bold" : "border-t border-black pt-1"}>
                  {cod ? `COD: COLLECT ${peso(o.total)}` : `PREPAID (${PAYMENT_METHOD_LABEL[o.checkout.paymentMethod]}) · DO NOT COLLECT`}
                </section>
                <section className="border-t border-black pt-1">
                  <div className="flex justify-between"><span>Order {o.number}</span><span>{(o.shipment!.weightGrams / 1000).toFixed(2)} kg</span></div>
                  <Barcode value={o.number} height={28} className="h-7 w-2/3" />
                  <ul className="mt-1">
                    {o.items.slice(0, 5).map((i, n) => <li key={n}>{i.quantity}× {i.productName}{i.variantName ? ` (${i.variantName})` : ""}</li>)}
                    {o.items.length > 5 && <li>+{o.items.length - 5} more item(s)</li>}
                  </ul>
                </section>
                <footer className="flex justify-between border-t border-black pt-1 text-[10px]">
                  <span>Packed {format(o.shipment!.createdAt, "MMM d, yyyy")}</span>
                  {tracking.startsWith("SBX-") && <span className="font-bold">SANDBOX: NOT A REAL SHIPMENT</span>}
                </footer>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
