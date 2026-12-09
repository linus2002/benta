import type { Metadata } from "next";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { listCouriers } from "@/server/admin/platform";
import { PageHeader, StatusPill } from "@/components/common/primitives";
import { Table } from "@/components/admin/filters";
import { CourierDialog } from "@/components/admin/forms";
import { peso } from "@/lib/money";

export const metadata: Metadata = { title: "Couriers" };

export default async function CouriersPage() {
  await io();
  await requireAdminPage("couriers.manage");
  const couriers = await listCouriers();
  return (
    <div>
      <PageHeader title="Couriers" description="Rates shown at checkout. Live API booking needs each courier's credentials (see .env.example); without them sellers enter tracking numbers manually." />
      <Table head={["Courier", "Base", "Per kg", "Inter-island", "ETA", "Shipments (30d)", "Status", ""]}>
        {couriers.map((c) => (
          <tr key={c.code}>
            <td className="p-3"><p className="font-medium">{c.name}</p><p className="font-mono text-xs text-muted-foreground">{c.code}</p></td>
            <td className="p-3 tabular-nums">{peso(c.baseFee)}</td>
            <td className="p-3 tabular-nums">{peso(c.perKgFee)}</td>
            <td className="p-3 tabular-nums">{peso(c.interIslandSurcharge)}</td>
            <td className="p-3">{c.etaDaysMin}–{c.etaDaysMax} days</td>
            <td className="p-3 tabular-nums">{c.shipments30d}</td>
            <td className="p-3"><StatusPill tone={c.isActive ? "green" : "gray"}>{c.isActive ? "active" : "off"}</StatusPill></td>
            <td className="p-3 text-right"><CourierDialog c={c} /></td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
