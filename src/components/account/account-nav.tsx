"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell, Bike, Bookmark, Gift, Heart, LayoutDashboard, MapPin, MessageCircle, Package, Settings, Star, Store, Tag, TrendingDown, Users,
} from "lucide-react";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/account", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/account/orders", label: "My orders", icon: Package },
  { href: "/account/reviews", label: "To review", icon: Star },
  { href: "/messages", label: "Messages", icon: MessageCircle },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/account/wishlist", label: "Wishlist", icon: Heart },
  { href: "/account/collections", label: "Collections", icon: Bookmark },
  { href: "/account/price-alerts", label: "Price alerts", icon: TrendingDown },
  { href: "/account/vouchers", label: "Vouchers", icon: Tag },
  { href: "/account/loyalty", label: "Loyalty", icon: Gift },
  { href: "/account/referrals", label: "Refer a friend", icon: Users },
  { href: "/account/addresses", label: "Addresses", icon: MapPin },
  { href: "/account/settings", label: "Settings", icon: Settings },
];

export function AccountNav({ isSeller, isRider }: { isSeller: boolean; isRider: boolean }) {
  const path = usePathname();
  const extra = [
    isSeller ? { href: "/seller", label: "Seller Center", icon: Store } : { href: "/account/sell", label: "Start selling", icon: Store },
    isRider ? { href: "/rider", label: "Rider app", icon: Bike } : { href: "/account/ride", label: "Become a rider", icon: Bike },
  ];
  return (
    <nav aria-label="Account" className="scrollbar-none flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
      {[...LINKS, ...extra].map((l) => {
        const active = "exact" in l && l.exact ? path === l.href : path === l.href || path.startsWith(l.href + "/");
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition",
              active ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <l.icon className="size-4" /> {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
