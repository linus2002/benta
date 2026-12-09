import Link from "next/link";
import { Suspense } from "react";
import { ShoppingCart, Store, Bike, ShieldCheck, Sparkles } from "lucide-react";
import { getCurrentUser } from "@/server/auth/session";
import { cartCount } from "@/server/cart/service";
import { unreadCount } from "@/server/notifications/service";
import { unreadConversationCount } from "@/server/chat/service";
import { getCategoriesTree } from "@/server/catalog/service";
import { site } from "@/config/site";
import { SearchBox } from "./search-box";
import { LiveBadges } from "./live-badges";
import { UserMenu } from "./user-menu";
import { buttonVariants } from "@/components/ui/button";

export function Logo({ href = "/", suffix }: { href?: string; suffix?: string }) {
  return (
    <Link href={href} className="flex shrink-0 items-center gap-2 font-semibold tracking-tight">
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">P</span>
      <span className="text-lg">{site.name}</span>
      {suffix && <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">{suffix}</span>}
    </Link>
  );
}

export async function SiteHeader() {
  const user = await getCurrentUser();
  const [count, unread, unreadMsgs, cats] = await Promise.all([
    user ? cartCount(user.id) : 0,
    user ? unreadCount(user.id) : 0,
    user ? unreadConversationCount(user.id) : 0,
    getCategoriesTree(),
  ]);

  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="hidden border-b bg-muted/40 text-xs text-muted-foreground md:block">
        <div className="container-page flex h-8 items-center justify-between">
          <div className="flex items-center gap-4">
            {user?.roles.includes("SELLER") ? (
              <Link href="/seller" className="flex items-center gap-1 hover:text-foreground"><Store className="size-3.5" /> Seller Center</Link>
            ) : (
              <Link href="/account/sell" className="flex items-center gap-1 hover:text-foreground"><Store className="size-3.5" /> Sell on {site.name}</Link>
            )}
            {user?.roles.includes("RIDER") ? (
              <Link href="/rider" className="flex items-center gap-1 hover:text-foreground"><Bike className="size-3.5" /> Rider app</Link>
            ) : (
              <Link href="/account/ride" className="flex items-center gap-1 hover:text-foreground"><Bike className="size-3.5" /> Become a rider</Link>
            )}
            {user?.roles.includes("ADMIN") && (
              <Link href="/admin" className="flex items-center gap-1 hover:text-foreground"><ShieldCheck className="size-3.5" /> Admin</Link>
            )}
          </div>
          <div className="flex items-center gap-4">
            <Link href="/track" className="hover:text-foreground">Track order</Link>
            <Link href="/help" className="hover:text-foreground">Help</Link>
          </div>
        </div>
      </div>

      <div className="container-page flex h-16 items-center gap-3 md:gap-6">
        <Logo />
        <Suspense fallback={<div className="h-10 flex-1" />}>
          <SearchBox className="hidden flex-1 md:block" />
        </Suspense>
        <div className="ml-auto flex items-center gap-0.5 md:ml-0">
          <Link href="/assistant" className="hidden rounded-full p-2 hover:bg-muted sm:inline-flex" aria-label="AI shopping assistant">
            <Sparkles className="size-5" />
          </Link>
          {user && <LiveBadges notifications={unread} messages={unreadMsgs} />}
          <Link href="/cart" className="relative rounded-full p-2 hover:bg-muted" aria-label={`Cart, ${count} items`}>
            <ShoppingCart className="size-5" />
            {count > 0 && <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">{count > 99 ? "99+" : count}</span>}
          </Link>
          {user ? (
            <UserMenu user={{ name: user.name, email: user.email, avatarUrl: user.avatarUrl, roles: user.roles }} />
          ) : (
            <div className="ml-2 flex items-center gap-2">
              <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>Log in</Link>
              <Link href="/register" className={buttonVariants({ size: "sm" }) + " hidden sm:inline-flex"}>Sign up</Link>
            </div>
          )}
        </div>
      </div>
      <div className="container-page pb-3 md:hidden">
        <Suspense fallback={<div className="h-10" />}>
          <SearchBox />
        </Suspense>
      </div>

      <nav className="hidden border-t md:block" aria-label="Categories">
        <div className="container-page scrollbar-none flex h-10 items-center gap-6 overflow-x-auto text-sm">
          {cats.map((c) => (
            <Link key={c.id} href={`/category/${c.slug}`} className="shrink-0 text-muted-foreground hover:text-foreground">{c.name}</Link>
          ))}
          <span className="h-4 w-px shrink-0 bg-border" />
          <Link href="/flash-deals" className="shrink-0 font-medium text-sale">Flash deals</Link>
          <Link href="/live" className="shrink-0 text-muted-foreground hover:text-foreground">Live</Link>
          <Link href="/group-buys" className="shrink-0 text-muted-foreground hover:text-foreground">Group buys</Link>
          <Link href="/feed" className="shrink-0 text-muted-foreground hover:text-foreground">Feed</Link>
        </div>
      </nav>
    </header>
  );
}
