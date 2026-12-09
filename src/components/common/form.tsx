"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { ActionResult } from "@/server/errors";

type FormAction<T> = (prev: ActionResult<T> | null, fd: FormData) => Promise<ActionResult<T>>;

/**
 * Form wired to a server action via useActionState.
 * - Shows toast on success/error, exposes field errors to <Field> children via context-free props.
 * - `onSuccess` can redirect/refresh. Works without JS (progressive enhancement).
 */
export function ActionForm<T>({
  action,
  children,
  className,
  onSuccess,
  resetOnSuccess,
  refresh = true,
  successToast = true,
}: {
  action: FormAction<T>;
  children: (state: ActionResult<T> | null) => React.ReactNode;
  className?: string;
  onSuccess?: (data: T) => void;
  resetOnSuccess?: boolean;
  refresh?: boolean;
  successToast?: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const last = useRef<typeof state>(null);

  useEffect(() => {
    if (!state || state === last.current) return;
    last.current = state;
    if (state.ok) {
      if (successToast && state.message) toast.success(state.message);
      if (resetOnSuccess) formRef.current?.reset();
      onSuccess?.(state.data);
      if (refresh) router.refresh();
    } else {
      toast.error(state.error);
    }
  }, [state, onSuccess, resetOnSuccess, refresh, router, successToast]);

  return (
    <form ref={formRef} action={formAction} className={className} noValidate>
      {children(state)}
    </form>
  );
}

export function SubmitButton({ children, className, variant, size, pendingText }: { children: React.ReactNode; className?: string; variant?: React.ComponentProps<typeof Button>["variant"]; size?: React.ComponentProps<typeof Button>["size"]; pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} className={className} variant={variant} size={size}>
      {pending && <Loader2 className="animate-spin" />}
      {pending && pendingText ? pendingText : children}
    </Button>
  );
}

export function Field({ label, name, errors, hint, children, className, required }: { label?: string; name: string; errors?: Record<string, string[]>; hint?: string; children: React.ReactNode; className?: string; required?: boolean }) {
  const err = errors?.[name]?.[0];
  return (
    <div className={cn("grid gap-1.5", className)}>
      {label && (
        <Label htmlFor={name} className="text-sm">
          {label}
          {required && <span className="text-sale">*</span>}
        </Label>
      )}
      {children}
      {err ? <p className="text-xs text-destructive" role="alert">{err}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export const fieldErrors = <T,>(s: ActionResult<T> | null) => (s && !s.ok ? s.fieldErrors : undefined);
