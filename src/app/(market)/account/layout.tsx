import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountNav } from "@/components/account/account-nav";
import { requireUserPage } from "@/server/auth/guards";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export const metadata: Metadata = { robots: { index: false } };

async function Sidebar() {
  const user = await requireUserPage("/account");
  return (
    <div className="space-y-4">
      <div className="hidden items-center gap-3 px-3 lg:flex">
        <Avatar className="size-10"><AvatarImage src={user.avatarUrl ?? undefined} alt="" /><AvatarFallback>{user.name[0]}</AvatarFallback></Avatar>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
      </div>
      <AccountNav isSeller={user.roles.includes("SELLER")} isRider={user.roles.includes("RIDER")} />
    </div>
  );
}

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="container-page grid gap-6 py-6 lg:grid-cols-[220px_1fr]">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <Suspense fallback={<div className="h-10 lg:h-96" />}>
          <Sidebar />
        </Suspense>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
