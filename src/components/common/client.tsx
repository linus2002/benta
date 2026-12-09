"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { ActionResult } from "@/server/errors";

/** Run a server action imperatively with pending state + toasts + router refresh. */
export function useRun() {
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = useCallback(
    <T,>(fn: () => Promise<ActionResult<T>>, opts?: { success?: string; onSuccess?: (d: T) => void; refresh?: boolean }) =>
      new Promise<ActionResult<T>>((resolve) => {
        start(async () => {
          const r = await fn();
          if (r.ok) {
            const msg = opts?.success ?? r.message;
            if (msg) toast.success(msg);
            opts?.onSuccess?.(r.data);
            if (opts?.refresh !== false) router.refresh();
          } else toast.error(r.error);
          resolve(r);
        });
      }),
    [router],
  );
  return { run, pending };
}

/** Button that runs an action, optionally behind a confirmation dialog. */
export function ActionButton<T>({
  action, children, confirm, success, variant, size, className, onSuccess, disabled,
}: {
  action: () => Promise<ActionResult<T>>;
  children: React.ReactNode;
  confirm?: { title: string; description?: string; confirmLabel?: string; destructive?: boolean };
  success?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  className?: string;
  onSuccess?: (d: T) => void;
  disabled?: boolean;
}) {
  const { run, pending } = useRun();
  const go = () => run(action, { success, onSuccess });
  if (!confirm)
    return (
      <Button type="button" variant={variant} size={size} className={className} disabled={pending || disabled} onClick={go}>
        {pending && <Loader2 className="animate-spin" />} {children}
      </Button>
    );
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button type="button" variant={variant} size={size} className={className} disabled={pending || disabled} />}>
        {pending && <Loader2 className="animate-spin" />} {children}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{confirm.title}</AlertDialogTitle>
          {confirm.description && <AlertDialogDescription>{confirm.description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant={confirm.destructive ? "destructive" : "default"} onClick={go}>
            {confirm.confirmLabel ?? "Confirm"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function Countdown({ to, className, onDone }: { to: string | Date; className?: string; onDone?: () => void }) {
  const target = new Date(to).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    // Start after mount (server render shows a placeholder, avoiding a hydration mismatch).
    const first = setTimeout(() => setNow(Date.now()), 0);
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, []);
  const left = now == null ? null : Math.max(0, target - now);
  useEffect(() => {
    if (left === 0) onDone?.();
  }, [left, onDone]);
  if (left == null) return <span className={className}>--:--:--</span>;
  const d = Math.floor(left / 86400000);
  const h = Math.floor((left % 86400000) / 3600000);
  const m = Math.floor((left % 3600000) / 60000);
  const s = Math.floor((left % 60000) / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <span className={className} suppressHydrationWarning>
      {d > 0 ? `${d}d ` : ""}
      {pad(h)}:{pad(m)}:{pad(s)}
    </span>
  );
}

export type RealtimeMessage = { channel: string; type: string; [k: string]: unknown };

/** Subscribe to the SSE stream (auto-reconnects via EventSource). */
export function useRealtime(params: string, onMessage: (m: RealtimeMessage) => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const es = new EventSource(`/api/realtime${params ? `?${params}` : ""}`);
    const h = (e: MessageEvent) => {
      try {
        onMessage(JSON.parse(e.data));
      } catch {}
    };
    es.addEventListener("message", h);
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, enabled]);
}

/** Uploads a file to /api/uploads; returns the public URL. */
export async function uploadFile(file: File, folder: string, accept: "image" | "video" | "document" | "media" = "image") {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("folder", folder);
  fd.append("accept", accept);
  const res = await fetch("/api/uploads", { method: "POST", body: fd });
  const json = (await res.json()) as { url?: string; error?: string };
  if (!res.ok || !json.url) throw new Error(json.error ?? "Upload failed");
  return json.url;
}
