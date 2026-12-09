"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bike, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/rider", label: "Deliveries", icon: Bike, match: (p: string) => p === "/rider" || p.startsWith("/rider/deliveries") },
  { href: "/rider/earnings", label: "Earnings", icon: Wallet, match: (p: string) => p.startsWith("/rider/earnings") },
];

export function RiderNav({ badge }: { badge: number }) {
  const path = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-background pb-[env(safe-area-inset-bottom)]" aria-label="Rider">
      <ul className="mx-auto grid max-w-xl grid-cols-2">
        {ITEMS.map((i) => {
          const on = i.match(path);
          return (
            <li key={i.href}>
              <Link href={i.href} aria-current={on ? "page" : undefined} className={cn("relative flex flex-col items-center gap-0.5 py-2 text-xs", on ? "text-primary" : "text-muted-foreground")}>
                <i.icon className="size-5" />{i.label}
                {i.href === "/rider" && badge > 0 && <span className="absolute top-1 left-1/2 ml-2 rounded-full bg-sale px-1.5 text-[10px] leading-4 text-white">{badge}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
