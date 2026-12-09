"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3, Boxes, CircleHelp, LayoutDashboard, MessageCircle, Package, Radio, Settings, ShoppingBag, Star, Tag, Users, Wallet, Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { NativeSelect } from "@/components/common/primitives";
import { useRun } from "@/components/common/client";
import { switchStoreAction } from "@/server/actions/seller";

const LINKS = [
  { href: "/seller", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/seller/orders", label: "Orders", icon: ShoppingBag, perm: "orders" },
  { href: "/seller/products", label: "Products", icon: Package, perm: "products" },
  { href: "/seller/inventory", label: "Inventory", icon: Boxes, perm: "products" },
  { href: "/seller/messages", label: "Messages", icon: MessageCircle, perm: "chat" },
  { href: "/seller/questions", label: "Questions", icon: CircleHelp, perm: "chat" },
  { href: "/seller/reviews", label: "Reviews", icon: Star, perm: "chat" },
  { href: "/seller/vouchers", label: "Vouchers", icon: Tag, perm: "promotions" },
  { href: "/seller/promotions", label: "Promotions", icon: Zap, perm: "promotions" },
  { href: "/seller/group-buys", label: "Group buys", icon: Users, perm: "promotions" },
  { href: "/seller/live", label: "Live", icon: Radio, perm: "live" },
  { href: "/seller/analytics", label: "Analytics", icon: BarChart3, perm: "analytics" },
  { href: "/seller/finance", label: "Finance", icon: Wallet, perm: "finance" },
  { href: "/seller/settings", label: "Settings", icon: Settings, perm: "settings" },
];

export function SellerNav({ perms, badges }: { perms: string[]; badges: Record<string, number> }) {
  const path = usePathname();
  const can = (p?: string) => !p || perms.includes("*") || perms.includes(p);
  return (
    <nav aria-label="Seller Center" className="scrollbar-none flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
      {LINKS.filter((l) => can(l.perm)).map((l) => {
        const active = l.exact ? path === l.href : path === l.href || path.startsWith(l.href + "/");
        const badge = badges[l.href];
        return (
          <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined}
            className={cn("flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition", active ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
            <l.icon className="size-4" /> {l.label}
            {badge ? <span className="ml-auto rounded-full bg-sale px-1.5 text-[11px] font-semibold text-white">{badge > 99 ? "99+" : badge}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function StoreSwitcher({ stores, current }: { stores: { id: string; name: string }[]; current: string }) {
  const { run, pending } = useRun();
  const router = useRouter();
  if (stores.length < 2) return null;
  return (
    <NativeSelect aria-label="Switch store" value={current} disabled={pending} className="h-8 w-44 text-sm"
      onChange={(e) => run(() => switchStoreAction(e.target.value), { onSuccess: () => router.push("/seller") })}>
      {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </NativeSelect>
  );
}
