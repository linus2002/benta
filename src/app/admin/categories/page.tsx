import type { Metadata } from "next";
import { io } from "next/cache";
import { requireAdminPage, hasAdminPermission } from "@/server/auth/guards";
import { listCategoriesAdmin } from "@/server/admin/ops";
import { PageHeader, StatusPill } from "@/components/common/primitives";
import { CategoryDialog, DefaultCommissionForm } from "@/components/admin/forms";
import { Table } from "@/components/admin/filters";

export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesPage() {
  await io();
  const me = await requireAdminPage("catalog.moderate");
  const { cats, defaultBps } = await listCategoriesAdmin();
  const top = cats.filter((c) => !c.parentId);
  const childrenOf = (id: string) => cats.filter((c) => c.parentId === id);
  const ordered = top.flatMap((t) => [{ c: t, depth: 0 }, ...childrenOf(t.id).map((c) => ({ c, depth: 1 }))]);
  const orphans = cats.filter((c) => c.parentId && !cats.some((p) => p.id === c.parentId));
  const parents = top.map((c) => ({ id: c.id, name: c.name }));
  return (
    <div className="space-y-4">
      <PageHeader title="Categories" description="Category tree, visibility, authenticity requirements and commission rates." actions={<CategoryDialog parents={parents} />} />
      {hasAdminPermission(me, "finance.commissions") && <section className="rounded-xl border bg-card p-4"><DefaultCommissionForm bps={defaultBps} /><p className="mt-2 text-xs text-muted-foreground">Rate order: store override → category rate → default. Applied when an order completes.</p></section>}
      <Table head={["Category", "Slug", "Products", "Commission", "Flags", ""]}>
        {[...ordered, ...orphans.map((c) => ({ c, depth: 1 }))].map(({ c, depth }) => (
          <tr key={c.id}>
            <td className="p-3"><span style={{ paddingLeft: depth * 20 }} className={depth ? "text-muted-foreground" : "font-medium"}>{depth ? "↳ " : ""}{c.name}</span></td>
            <td className="p-3 font-mono text-xs">{c.slug}</td>
            <td className="p-3 tabular-nums">{c._count.products}</td>
            <td className="p-3 tabular-nums">{c.commissionBps != null ? `${c.commissionBps / 100}%` : <span className="text-muted-foreground">default</span>}</td>
            <td className="p-3"><div className="flex flex-wrap gap-1">{!c.isActive && <StatusPill tone="gray">hidden</StatusPill>}{c.requiresAuthenticity && <StatusPill tone="amber">authenticity</StatusPill>}</div></td>
            <td className="p-3 text-right"><CategoryDialog cat={c} parents={parents} /></td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
