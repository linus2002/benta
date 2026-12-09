import type { Metadata } from "next";
import Link from "next/link";
import { Bell, MessageCircle, Package, ShieldAlert, Tag, Truck, Wallet, Star, Radio } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { listNotifications } from "@/server/notifications/service";
import { EmptyState, PageHeader, PaginationLinks } from "@/components/common/primitives";
import { MarkAllRead, MarkSeen } from "@/components/account/mark-read";
import { pageParam } from "@/lib/validation";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";

export const metadata: Metadata = { title: "Notifications" };

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  ORDER: Package, SHIPPING: Truck, PAYMENT: Wallet, REFUND: Wallet, PROMOTION: Tag, MESSAGE: MessageCircle, SECURITY: ShieldAlert, REVIEW: Star, LIVE: Radio, PRICE_DROP: Tag,
};

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const sp = await searchParams;
  const user = await requireUserPage("/notifications");
  const data = await listNotifications(user.id, { page: pageParam.parse(sp.page) });
  const unreadIds = data.items.filter((n) => !n.readAt).map((n) => n.id);
  return (
    <div className="container-page max-w-3xl py-6">
      <PageHeader title="Notifications" actions={<MarkAllRead disabled={unreadIds.length === 0} />} />
      <MarkSeen ids={unreadIds} />
      {data.items.length === 0 ? (
        <EmptyState icon={Bell} title="No notifications yet" description="Order updates, price drops and messages will appear here." />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {data.items.map((n) => {
            const Icon = ICONS[n.type] ?? Bell;
            const inner = (
              <div className={cn("flex gap-3 p-4", !n.readAt && "bg-primary/5")}>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Icon className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <p className={cn("text-sm", !n.readAt && "font-semibold")}>{n.title}</p>
                  <p className="text-sm text-muted-foreground">{n.body}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{formatDistanceToNow(n.createdAt, { addSuffix: true })}</p>
                </div>
                {!n.readAt && <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
              </div>
            );
            return <li key={n.id}>{n.link ? <Link href={n.link} className="block hover:bg-muted/40">{inner}</Link> : inner}</li>;
          })}
        </ul>
      )}
      <PaginationLinks page={data.page} pages={data.pages} buildHref={(p) => `/notifications?page=${p}`} />
    </div>
  );
}
