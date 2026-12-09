import type { Metadata } from "next";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { listCouriers } from "@/server/admin/platform";
import { PageHeader, StatusPill } from "@/components/common/primitives";
import { Table } from "@/components/admin/filters";
import { CourierDialog } from "@/components/admin/forms";
import { peso } from "@/lib/money";
import { courierMode, type CourierMode } from "@/lib/integrations/couriers";

const MODE: Record<CourierMode, { label: string; tone: "green" | "amber" | "gray" | "blue" }> = {
  internal: { label: "Palengke riders", tone: "blue" },
  api: { label: "API connected", tone: "green" },
  sandbox: { label: "Sandbox (dev only)", tone: "amber" },
  manual: { label: "Manual tracking no.", tone: "gray" },
};

export const metadata: Metadata = { title: "Couriers" };

export default async function CouriersPage() {
  await io();
  await requireAdminPage("couriers.manage");
  const couriers = await listCouriers();
  return (
    <div>
      <PageHeader title="Couriers" description="Rates shown at checkout. Lalamove books through its API once LALAMOVE_API_KEY/SECRET are set. J&T, LBC, Ninja Van and Flash APIs are partner-only: sellers type the tracking number, and partners can push updates to /api/webhooks/couriers/[code]." />
      <Table head={["Courier", "Base", "Per kg", "Inter-island", "ETA", "Shipments (30d)", "Booking", "Status", ""]}>
        {couriers.map((c) => (
          <tr key={c.code}>
            <td className="p-3"><p className="font-medium">{c.name}</p><p className="font-mono text-xs text-muted-foreground">{c.code}</p></td>
            <td className="p-3 tabular-nums">{peso(c.baseFee)}</td>
            <td className="p-3 tabular-nums">{peso(c.perKgFee)}</td>
            <td className="p-3 tabular-nums">{peso(c.interIslandSurcharge)}</td>
            <td className="p-3">{c.etaDaysMin}–{c.etaDaysMax} days</td>
            <td className="p-3 tabular-nums">{c.shipments30d}</td>
            <td className="p-3"><StatusPill tone={MODE[courierMode(c.code)].tone}>{MODE[courierMode(c.code)].label}</StatusPill></td>
            <td className="p-3"><StatusPill tone={c.isActive ? "green" : "gray"}>{c.isActive ? "active" : "off"}</StatusPill></td>
            <td className="p-3 text-right"><CourierDialog c={c} /></td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
