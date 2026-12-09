"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bike, Bug, Flag, FolderTree, Gavel, LayoutDashboard, Megaphone, Package, Receipt, ScrollText, Settings, Shield, ShieldAlert, ShieldCheck, ShoppingBag, Store, Truck, Undo2, Users, Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";

export const ADMIN_LINKS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, perm: "dashboard.view", exact: true },
  { href: "/admin/users", label: "Users", icon: Users, perm: "users.manage" },
  { href: "/admin/sellers", label: "Sellers", icon: Store, perm: "sellers.manage" },
  { href: "/admin/riders", label: "Riders", icon: Bike, perm: "couriers.manage" },
  { href: "/admin/products", label: "Products", icon: Package, perm: "catalog.moderate" },
  { href: "/admin/categories", label: "Categories", icon: FolderTree, perm: "catalog.moderate" },
  { href: "/admin/orders", label: "Orders", icon: ShoppingBag, perm: "orders.manage" },
  { href: "/admin/disputes", label: "Disputes", icon: Gavel, perm: "disputes.manage" },
  { href: "/admin/payments", label: "Payments", icon: Receipt, perm: "finance.view" },
  { href: "/admin/refunds", label: "Refunds", icon: Undo2, perm: "finance.refunds" },
  { href: "/admin/payouts", label: "Payouts", icon: Wallet, perm: "finance.payouts" },
  { href: "/admin/promotions", label: "Promotions", icon: Megaphone, perm: "promotions.manage" },
  { href: "/admin/couriers", label: "Couriers", icon: Truck, perm: "couriers.manage" },
  { href: "/admin/reports", label: "Reports & fraud", icon: Flag, perm: "content.moderate" },
  { href: "/admin/risk", label: "Order risk", icon: ShieldAlert, perm: "fraud.manage" },
  { href: "/admin/moderation", label: "Moderation", icon: ShieldCheck, perm: "content.moderate" },
  { href: "/admin/errors", label: "Errors", icon: Bug, perm: "settings.manage" },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText, perm: "audit.view" },
  { href: "/admin/settings", label: "Settings", icon: Settings, perm: "settings.manage" },
  { href: "/admin/roles", label: "Admin roles", icon: Shield, perm: "admins.manage" },
] as const;

export function AdminNav({ perms, badges }: { perms: string[]; badges: Record<string, number> }) {
  const path = usePathname();
  const can = (p: string) => perms.includes("*") || perms.includes(p) || (p === "content.moderate" && perms.includes("fraud.manage"));
  return (
    <nav aria-label="Admin" className="scrollbar-none flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
      {ADMIN_LINKS.filter((l) => can(l.perm)).map((l) => {
        const active = "exact" in l ? path === l.href : path === l.href || path.startsWith(l.href + "/");
        const badge = badges[l.href];
        return (
          <Link key={l.href} href={l.href} aria-current={active ? "page" : undefined}
            className={cn("flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition", active ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
            <l.icon className="size-4" /> {l.label}
            {badge ? <span className="ml-auto rounded-full bg-sale px-1.5 text-[11px] leading-5 font-medium text-white">{badge > 99 ? "99+" : badge}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
