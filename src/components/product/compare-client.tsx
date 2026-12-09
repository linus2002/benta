"use client";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { COMPARE_KEY } from "./buy-box";

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(COMPARE_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 4) : [];
  } catch {
    return [];
  }
}

/** When /compare is opened without ids, restore the list saved on this device. */
const noSubscribe = () => () => {};

export function RestoreCompare() {
  const router = useRouter();
  // null during SSR/hydration; the saved list once on the client.
  const saved = useSyncExternalStore(noSubscribe, () => localStorage.getItem(COMPARE_KEY) ?? "[]", () => null);
  const ids = useMemo(() => (saved == null ? null : read()), [saved]);
  useEffect(() => {
    if (ids?.length) router.replace(`/compare?ids=${ids.join(",")}`);
  }, [ids, router]);
  return ids && ids.length === 0 ? null : <p className="py-10 text-center text-sm text-muted-foreground">Loading your comparison…</p>;
}

export function RemoveFromCompare({ id, ids }: { id: string; ids: string[] }) {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label="Remove from comparison"
      onClick={() => {
        const next = ids.filter((x) => x !== id);
        localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
        router.replace(next.length ? `/compare?ids=${next.join(",")}` : "/compare?ids=");
      }}
    >
      <X />
    </Button>
  );
}
