"use client";

import Link from "next/link";
import { LogOut, Package, Heart, User, Store, Bike, ShieldCheck, MapPin, Settings } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { logoutAction } from "@/server/auth/actions";

export function UserMenu({ user }: { user: { name: string; email: string; avatarUrl: string | null; roles: string[] } }) {
  const initials = user.name.split(" ").map((p) => p[0]).slice(0, 2).join("");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="ml-1 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50" aria-label="Account menu">
        <Avatar className="size-8">
          {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <div className="font-medium text-foreground">{user.name}</div>
            <div className="truncate text-xs font-normal">{user.email}</div>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/account" />}><User /> My account</DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/account/orders" />}><Package /> My orders</DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/account/wishlist" />}><Heart /> Wishlist</DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/account/addresses" />}><MapPin /> Addresses</DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/account/settings" />}><Settings /> Settings</DropdownMenuItem>
        <DropdownMenuSeparator />
        {user.roles.includes("SELLER") && <DropdownMenuItem render={<Link href="/seller" />}><Store /> Seller Center</DropdownMenuItem>}
        {user.roles.includes("RIDER") && <DropdownMenuItem render={<Link href="/rider" />}><Bike /> Rider app</DropdownMenuItem>}
        {user.roles.includes("ADMIN") && <DropdownMenuItem render={<Link href="/admin" />}><ShieldCheck /> Admin center</DropdownMenuItem>}
        {(user.roles.includes("SELLER") || user.roles.includes("RIDER") || user.roles.includes("ADMIN")) && <DropdownMenuSeparator />}
        <DropdownMenuItem onClick={() => logoutAction()}><LogOut /> Log out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
