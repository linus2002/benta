"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Bell, MessageCircle } from "lucide-react";
import { useRealtime } from "@/components/common/client";

/** Header icons whose counts update in realtime via SSE. */
export function LiveBadges({ notifications, messages }: { notifications: number; messages: number }) {
  const [n, setN] = useState(notifications);
  const [m, setM] = useState(messages);
  const router = useRouter();

  useRealtime("", (e) => {
    if (e.type === "notification") {
      setN((x) => x + 1);
      const notif = e.notification as { title: string; body: string; link?: string };
      toast(notif.title, { description: notif.body, action: notif.link ? { label: "View", onClick: () => router.push(notif.link!) } : undefined });
    }
    if (e.type === "notifications_read") setN(0);
    if (e.type === "message") setM((x) => x + 1);
    if (e.type === "conversation_read") setM((x) => Math.max(0, x - 1));
  });

  return (
    <>
      <Link href="/messages" className="relative rounded-full p-2 hover:bg-muted" aria-label={`Messages${m ? `, ${m} unread` : ""}`}>
        <MessageCircle className="size-5" />
        {m > 0 && <Dot n={m} />}
      </Link>
      <Link href="/notifications" className="relative rounded-full p-2 hover:bg-muted" aria-label={`Notifications${n ? `, ${n} unread` : ""}`}>
        <Bell className="size-5" />
        {n > 0 && <Dot n={n} />}
      </Link>
    </>
  );
}

const Dot = ({ n }: { n: number }) => (
  <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-sale px-1 text-[10px] font-semibold text-white">{n > 99 ? "99+" : n}</span>
);
