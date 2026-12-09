import type { Metadata } from "next";
import { MapPin } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { db } from "@/server/db";
import { EmptyState, PageHeader } from "@/components/common/primitives";
import { AddressDialog } from "@/components/account/address-dialog";
import { DeleteAddressButton } from "@/components/account/account-buttons";

export const metadata: Metadata = { title: "Addresses" };

export default async function AddressesPage() {
  const user = await requireUserPage("/account/addresses");
  const addresses = await db.address.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
  return (
    <div>
      <PageHeader title="Addresses" description="Up to 10 delivery addresses." actions={addresses.length < 10 && <AddressDialog />} />
      {addresses.length === 0 ? (
        <EmptyState icon={MapPin} title="No saved addresses" description="Add an address to speed up checkout." />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {addresses.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm">
              <div>
                <p><span className="font-medium">{a.recipient}</span> <span className="text-muted-foreground">· {a.phone}</span></p>
                <p className="text-muted-foreground">{[a.line1, a.line2, a.barangay, a.city, a.province, a.postalCode].filter(Boolean).join(", ")}</p>
                <div className="mt-1 flex gap-1.5">
                  <span className="rounded bg-muted px-1.5 text-xs">{a.label}</span>
                  {a.isDefault && <span className="rounded bg-primary/10 px-1.5 text-xs text-primary">Default</span>}
                </div>
              </div>
              <div className="flex gap-1">
                <AddressDialog initial={{ ...a }} />
                <DeleteAddressButton id={a.id} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
