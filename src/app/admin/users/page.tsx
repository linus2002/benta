import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { listUsers } from "@/server/admin/people";
import { PageHeader, PaginationLinks, StatusPill } from "@/components/common/primitives";
import { FilterBar, Table } from "@/components/admin/filters";
import { format } from "date-fns";
import type { UserRole, UserStatus } from "@/generated/prisma/enums";

export const metadata: Metadata = { title: "Users" };
const ROLES = ["BUYER", "SELLER", "RIDER", "ADMIN"];
const STATUSES = ["ACTIVE", "SUSPENDED", "BANNED"];

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string; role?: string; status?: string; page?: string }> }) {
  await io();
  await requireAdminPage("users.manage");
  const sp = await searchParams;
  const role = ROLES.includes(sp.role ?? "") ? (sp.role as UserRole) : undefined;
  const status = STATUSES.includes(sp.status ?? "") ? (sp.status as UserStatus) : undefined;
  const r = await listUsers({ q: sp.q, role, status, page: Number(sp.page) || 1 });
  const href = (p: number) => `/admin/users?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(role ? { role } : {}), ...(status ? { status } : {}), page: String(p) })}`;
  return (
    <div>
      <PageHeader title="Users" description={`${r.total.toLocaleString()} accounts`} />
      <FilterBar base="/admin/users" param="role" current={role ?? ""} q={sp.q ?? ""} tabs={[["", "All"], ...ROLES.map((x) => [x, x[0] + x.slice(1).toLowerCase() + "s"] as [string, string])]} extra={{ status }} />
      <FilterBar base="/admin/users" current={status ?? ""} q={false} tabs={[["", "Any status"], ...STATUSES.map((x) => [x, x.toLowerCase()] as [string, string])]} extra={{ role, q: sp.q }} />
      <Table head={["Name", "Email / phone", "Roles", "Orders", "Joined", "Status"]} empty={r.items.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">No users match.</p>}>
        {r.items.map((u) => (
          <tr key={u.id} className="hover:bg-muted/30">
            <td className="p-3"><Link href={`/admin/users/${u.id}`} className="font-medium hover:underline">{u.name}</Link>{u.isDemo && <span className="ml-1.5 text-[10px] text-muted-foreground uppercase">demo</span>}</td>
            <td className="p-3 text-xs">{u.email}<br /><span className="text-muted-foreground">{u.phone ?? "—"}</span></td>
            <td className="p-3 text-xs">{u.roles.join(", ").toLowerCase()}</td>
            <td className="p-3 tabular-nums">{u._count.orders}</td>
            <td className="p-3 text-xs whitespace-nowrap">{format(u.createdAt, "MMM d, yyyy")}</td>
            <td className="p-3"><StatusPill tone={u.status === "ACTIVE" ? "green" : "red"}>{u.status.toLowerCase()}</StatusPill></td>
          </tr>
        ))}
      </Table>
      <div className="mt-4"><PaginationLinks page={r.page} pages={r.pages} buildHref={href} /></div>
    </div>
  );
}
