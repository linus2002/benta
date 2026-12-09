import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { ShoppingBag } from "lucide-react";
import { sellerPage } from "@/server/seller/page";
import { listStoreOrders, SELLER_TABS } from "@/server/orders/service";
import { ORDER_STATUS_LABEL } from "@/server/orders/state";
import { PAYMENT_METHOD_LABEL } from "@/lib/integrations/payments/types";
import { EmptyState, Img, PageHeader, PaginationLinks, StatusPill, orderTone } from "@/components/common/primitives";
import { Input } from "@/components/ui/input";
import { BulkOrdersBar } from "@/components/seller/bulk-orders";
import { peso } from "@/lib/money";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Orders" };

const TAB_LABEL: Record<string, string> = { all: "All", unpaid: "Unpaid", to_process: "To process", ready: "Ready to ship", shipped: "Shipping", delivered: "Delivered", cancelled: "Cancelled", returns: "Returns", refunded: "Refunded" };

export default async function SellerOrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; page?: string }> }) {
  await io();
  const ctx = await sellerPage("orders", "/seller/orders");
  const sp = await searchParams;
  const tab = sp.tab && sp.tab in SELLER_TABS ? sp.tab : "all";
  const data = await listStoreOrders(ctx.store.id, { tab, q: sp.q, page: Number(sp.page) || 1 });
  const bulk = tab === "to_process" ? "process" : tab === "ready" ? "ready" : null;
  const href = (o: Record<string, string | undefined>) => `/seller/orders?${new URLSearchParams(Object.entries({ tab, q: sp.q, ...o }).filter(([, v]) => v && v !== "all") as [string, string][])}`;
  return (
    <div>
      <PageHeader title="Orders" />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="scrollbar-none flex gap-1 overflow-x-auto">
          {Object.keys(SELLER_TABS).map((k) => (
            <Link key={k} href={href({ tab: k, page: undefined })} className={cn("shrink-0 rounded-full border px-3 py-1 text-sm", tab === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>
              {TAB_LABEL[k]} {data.tabCounts[k] ? <span className="opacity-70">{data.tabCounts[k]}</span> : null}
            </Link>
          ))}
        </div>
        <form className="ml-auto" action="/seller/orders">
          {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
          <Input name="q" defaultValue={sp.q} placeholder="Order no., buyer or product" className="h-9 w-64" aria-label="Search orders" />
        </form>
      </div>
      {data.items.length > 0 && bulk && <BulkOrdersBar mode={bulk} />}
      {data.items.length === 0 ? (
        <EmptyState icon={ShoppingBag} title={sp.q ? "No matching orders" : "No orders here"} description={tab === "to_process" ? "You're all caught up." : undefined} />
      ) : (
        <ul className="space-y-3">
          {data.items.map((o) => (
            <li key={o.id} className="flex rounded-xl border bg-card">
              {bulk && (
                <label className="flex items-start border-r px-3 pt-3" aria-label={`Select order ${o.number}`}>
                  <input type="checkbox" form="bulk-orders" name="ids" value={o.id} className="size-4 accent-primary" />
                </label>
              )}
              <Link href={`/seller/orders/${o.id}`} className="block min-w-0 flex-1 hover:bg-muted/30">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-4 py-2.5 text-sm">
                  <span className="font-mono font-medium">{o.number}</span>
                  <span className="text-muted-foreground">{o.buyer.name}</span>
                  <span className="text-xs text-muted-foreground">{format(o.createdAt, "MMM d, h:mm a")}</span>
                  <span className="ml-auto"><StatusPill tone={orderTone(o.status)}>{ORDER_STATUS_LABEL[o.status]}</StatusPill></span>
                </div>
                <div className="flex items-center gap-4 p-4">
                  <div className="flex -space-x-2">{o.items.map((i, k) => <Img key={k} src={i.imageUrl} alt="" className="size-12 rounded-lg border-2 border-card" />)}</div>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="line-clamp-1">{o.items[0]?.productName}{o._count.items > 1 ? ` + ${o._count.items - 1} more` : ""}</p>
                    <p className="text-xs text-muted-foreground">{PAYMENT_METHOD_LABEL[o.checkout.paymentMethod]} · {o.courierCode}{o.shipment ? ` · ${o.shipment.trackingNumber}` : ""}</p>
                  </div>
                  <span className="font-semibold">{peso(o.total)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4"><PaginationLinks page={data.page} pages={data.pages} buildHref={(n) => href({ page: String(n) })} /></div>
    </div>
  );
}
