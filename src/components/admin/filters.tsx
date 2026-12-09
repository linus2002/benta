import Link from "next/link";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Server-rendered GET filter bar: plain links for tabs, a search box that preserves the tab. */
export function FilterBar({ base, tabs, current, q, param = "status", extra }: { base: string; tabs?: [string, string, number?][]; current?: string; q?: string | false; param?: string; extra?: Record<string, string | undefined> }) {
  const hrefFor = (v: string) => {
    const sp = new URLSearchParams();
    if (v) sp.set(param, v);
    if (q) sp.set("q", q);
    for (const [k, val] of Object.entries(extra ?? {})) if (val) sp.set(k, val);
    const s = sp.toString();
    return s ? `${base}?${s}` : base;
  };
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      {tabs && (
        <nav className="scrollbar-none flex gap-1 overflow-x-auto rounded-lg border bg-background p-1 text-sm" aria-label="Filter">
          {tabs.map(([v, label, n]) => (
            <Link key={v} href={hrefFor(v)} aria-current={(current ?? "") === v ? "page" : undefined} className={cn("shrink-0 rounded-md px-3 py-1", (current ?? "") === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
              {label}{n ? <span className="ml-1 opacity-70">({n})</span> : null}
            </Link>
          ))}
        </nav>
      )}
      {q !== false && (
        <form action={base} className="flex flex-1 items-center gap-2 sm:max-w-sm" role="search">
          {current && <input type="hidden" name={param} value={current} />}
          {Object.entries(extra ?? {}).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
          <Input name="q" defaultValue={q || ""} placeholder="Search…" aria-label="Search" />
          <Button type="submit" size="icon" variant="outline" aria-label="Search"><Search /></Button>
        </form>
      )}
    </div>
  );
}

export function Table({ head, children, empty }: { head: React.ReactNode[]; children: React.ReactNode; empty?: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground"><tr>{head.map((h, i) => <th key={i} className="p-3 font-medium whitespace-nowrap">{h}</th>)}</tr></thead>
        <tbody className="divide-y">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}

export const storeTone = (s: string) => (s === "ACTIVE" ? "green" : s === "PENDING" ? "amber" : s === "SUSPENDED" || s === "REJECTED" ? "red" : "gray") as "green" | "amber" | "red" | "gray";
export const payoutTone = { REQUESTED: "amber", APPROVED: "blue", PAID: "green", REJECTED: "red" } as const;
