"use client";

import { useEffect } from "react";
import { CheckCheck } from "lucide-react";
import { ActionButton } from "@/components/common/client";
import { markNotificationsReadAction } from "@/server/actions/buyer";

export function MarkAllRead({ disabled }: { disabled: boolean }) {
  return (
    <ActionButton variant="outline" size="sm" disabled={disabled} action={() => markNotificationsReadAction()} success="All caught up">
      <CheckCheck /> Mark all as read
    </ActionButton>
  );
}

/** Marks the notifications currently on screen as read after they've been seen. */
export function MarkSeen({ ids }: { ids: string[] }) {
  useEffect(() => {
    if (!ids.length) return;
    const t = setTimeout(() => void markNotificationsReadAction(ids), 2500);
    return () => clearTimeout(t);
  }, [ids]);
  return null;
}
