"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Search, Clock, Store, Tag } from "lucide-react";
import { cn } from "@/lib/utils";

type Suggest = {
  products: { name: string; slug: string }[];
  categories: { name: string; slug: string }[];
  stores: { name: string; slug: string }[];
  history: string[];
};

export function SearchBox({ className }: { className?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Suggest | null>(null);
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search/suggest?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => r.json())
        .then(setData)
        .catch(() => {});
    }, 150);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, open]);

  useEffect(() => {
    const close = (e: MouseEvent) => !boxRef.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const items: { label: string; href: string; icon: "history" | "product" | "cat" | "store" }[] = [
    ...(q.length < 2 ? (data?.history ?? []).map((h) => ({ label: h, href: `/search?q=${encodeURIComponent(h)}`, icon: "history" as const })) : []),
    ...(data?.products ?? []).map((p) => ({ label: p.name, href: `/search?q=${encodeURIComponent(p.name)}`, icon: "product" as const })),
    ...(data?.categories ?? []).map((c) => ({ label: `in ${c.name}`, href: `/category/${c.slug}${q ? `?q=${encodeURIComponent(q)}` : ""}`, icon: "cat" as const })),
    ...(data?.stores ?? []).map((s) => ({ label: s.name, href: `/store/${s.slug}`, icon: "store" as const })),
  ];

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (active >= 0 && items[active]) router.push(items[active].href);
    else if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
    setOpen(false);
  }

  return (
    <div ref={boxRef} className={cn("relative", className)}>
      <form onSubmit={submit} role="search">
        <label htmlFor="site-search" className="sr-only">Search products</label>
        <div className="flex h-10 items-center rounded-full border bg-muted/50 pr-1 pl-4 focus-within:border-ring focus-within:bg-background focus-within:ring-3 focus-within:ring-ring/30">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            id="site-search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(-1);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(-1, a - 1)); }
              if (e.key === "Escape") setOpen(false);
            }}
            placeholder="Search products, brands and stores"
            className="h-full w-full min-w-0 bg-transparent px-3 text-sm outline-none"
            autoComplete="off"
            role="combobox"
            aria-expanded={open && items.length > 0}
            aria-controls="search-suggestions"
          />
          <button type="submit" className="h-8 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90">Search</button>
        </div>
      </form>
      {open && items.length > 0 && (
        <ul id="search-suggestions" role="listbox" className="absolute inset-x-0 top-12 z-50 overflow-hidden rounded-xl border bg-popover py-1 shadow-lg">
          {items.map((it, i) => {
            const Icon = it.icon === "history" ? Clock : it.icon === "store" ? Store : it.icon === "cat" ? Tag : Search;
            return (
              <li key={it.href + i} role="option" aria-selected={i === active}>
                <Link href={it.href} onClick={() => setOpen(false)} className={cn("flex items-center gap-3 px-4 py-2 text-sm hover:bg-muted", i === active && "bg-muted")}>
                  <Icon className="size-4 text-muted-foreground" />
                  <span className="truncate">{it.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
