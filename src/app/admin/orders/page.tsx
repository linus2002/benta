import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { listOrdersAdmin } from "@/server/admin/ops";
import { PageHeader, PaginationLinks, StatusPill, orderTone } from "@/components/common/primitives";
import { FilterBar, Table } from "@/components/admin/filters";
import { peso } from "@/lib/money";
import { format } from "date-fns";
import type { OrderStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Orders" };
const STATUSES = ["PENDING_PAYMENT", "TO_PROCESS", "READY_TO_SHIP", "SHIPPED", "FAILED_DELIVERY", "DELIVERED", "RETURN_REQUESTED", "COMPLETED", "CANCELLED", "REFUNDED"];

export default async function OrdersAdmin({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  await io();
  await requireAdminPage("orders.manage");
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status ?? "") ? (sp.status as OrderStatus) : undefined;
  const r = await listOrdersAdmin({ status, q: sp.q, page: Number(sp.page) || 1 });
  return (
    <div>
      <PageHeader title="Orders" description="Search by order number, buyer email, store or tracking number." />
      <FilterBar base="/admin/orders" current={status ?? ""} q={sp.q ?? ""} tabs={[["", "All"], ...STATUSES.map((s) => [s, s.toLowerCase().replaceAll("_", " ")] as [string, string])]} />
      <Table head={["Order", "Buyer", "Store", "Payment", "Total", "Placed", "Status"]} empty={r.items.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No orders match.</p>}>
        {r.items.map((o) => (
          <tr key={o.id} className="hover:bg-muted/30">
            <td className="p-3"><Link href={`/admin/orders/${o.id}`} className="font-medium hover:underline">{o.number}</Link></td>
            <td className="p-3 text-xs">{o.buyer.name}<br /><span className="text-muted-foreground">{o.buyer.email}</span></td>
            <td className="p-3 text-xs">{o.store.name}</td>
            <td className="p-3 text-xs">{o.checkout.paymentMethod} · {o.courierCode}</td>
            <td className="p-3 tabular-nums">{peso(o.total)}</td>
            <td className="p-3 text-xs whitespace-nowrap">{format(o.createdAt, "MMM d, h:mm a")}</td>
            <td className="p-3"><StatusPill tone={orderTone(o.status)}>{o.status.toLowerCase().replaceAll("_", " ")}</StatusPill></td>
          </tr>
        ))}
      </Table>
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={(n) => `/admin/orders?${new URLSearchParams({ ...(status ? { status } : {}), ...(sp.q ? { q: sp.q } : {}), page: String(n) })}`} /></div>
    </div>
  );
}
