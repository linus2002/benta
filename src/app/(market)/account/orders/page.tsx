import type { Metadata } from "next";
import Link from "next/link";
import { Package, Store } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { BUYER_TABS, listBuyerOrders } from "@/server/orders/service";
import { ORDER_STATUS_LABEL } from "@/server/orders/state";
import { EmptyState, Img, PageHeader, PaginationLinks, StatusPill, orderTone } from "@/components/common/primitives";
import { buttonVariants } from "@/components/ui/button";
import { peso } from "@/lib/money";
import { pageParam } from "@/lib/validation";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

export const metadata: Metadata = { title: "My orders" };

const TAB_LABEL: Record<string, string> = { all: "All", to_pay: "To pay", to_ship: "To ship", to_receive: "To receive", completed: "Completed", cancelled: "Cancelled", returns: "Returns" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ tab?: string; page?: string }> }) {
  const sp = await searchParams;
  const user = await requireUserPage("/account/orders");
  const tab = sp.tab && sp.tab in BUYER_TABS ? sp.tab : "all";
  const page = pageParam.parse(sp.page);
  const data = await listBuyerOrders(user.id, tab, page);

  return (
    <div>
      <PageHeader title="My orders" />
      <nav className="scrollbar-none mb-4 flex gap-1 overflow-x-auto border-b" aria-label="Order status">
        {Object.keys(BUYER_TABS).map((t) => (
          <Link key={t} href={t === "all" ? "/account/orders" : `/account/orders?tab=${t}`} aria-current={t === tab ? "page" : undefined}
            className={cn("shrink-0 border-b-2 px-3 py-2 text-sm", t === tab ? "border-primary font-medium text-primary" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {TAB_LABEL[t]}
          </Link>
        ))}
      </nav>
      {data.items.length === 0 ? (
        <EmptyState icon={Package} title="No orders here" description="Orders you place will show up here." action={<Link href="/" className={buttonVariants()}>Shop now</Link>} />
      ) : (
        <ul className="space-y-3">
          {data.items.map((o) => (
            <li key={o.id} className="rounded-xl border bg-card">
              <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5 text-sm">
                <Link href={`/store/${o.store.slug}`} className="flex items-center gap-1.5 font-medium hover:text-primary"><Store className="size-4" />{o.store.name}</Link>
                <StatusPill tone={orderTone(o.status)}>{ORDER_STATUS_LABEL[o.status]}</StatusPill>
              </div>
              <Link href={`/account/orders/${o.id}`} className="block space-y-2 px-4 py-3 hover:bg-muted/40">
                {o.items.map((i, idx) => (
                  <div key={idx} className="flex items-center gap-3 text-sm">
                    <Img src={i.imageUrl} alt="" className="size-14 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate">{i.productName}</p>
                      <p className="text-xs text-muted-foreground">{i.variantName !== "Default" ? `${i.variantName} · ` : ""}x{i.quantity}</p>
                    </div>
                    <span>{peso(i.unitPrice)}</span>
                  </div>
                ))}
                {o._count.items > o.items.length && <p className="text-xs text-muted-foreground">+{o._count.items - o.items.length} more item(s)</p>}
              </Link>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-sm">
                <span className="text-xs text-muted-foreground">{o.number} · {format(o.createdAt, "MMM d, yyyy")}</span>
                <div className="flex items-center gap-3">
                  <span>Total: <b>{peso(o.total)}</b></span>
                  {o.status === "PENDING_PAYMENT" && o.checkout.payment?.status === "PENDING" && o.checkout.payment.checkoutUrl && (
                    <a href={o.checkout.payment.checkoutUrl} className={buttonVariants({ size: "sm" })}>Pay now</a>
                  )}
                  <Link href={`/account/orders/${o.id}`} className={buttonVariants({ size: "sm", variant: "outline" })}>Details</Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <PaginationLinks page={data.page} pages={data.pages} buildHref={(p) => `/account/orders?${new URLSearchParams({ ...(tab !== "all" ? { tab } : {}), page: String(p) })}`} />
    </div>
  );
}
