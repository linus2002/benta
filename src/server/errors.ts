import { z } from "zod";

/** Errors whose message is safe to show to end users. */
export class AppError extends Error {
  constructor(
    message: string,
    public code:
      | "UNAUTHENTICATED"
      | "FORBIDDEN"
      | "NOT_FOUND"
      | "VALIDATION"
      | "CONFLICT"
      | "RATE_LIMITED"
      | "OUT_OF_STOCK"
      | "PAYMENT"
      | "BAD_REQUEST" = "BAD_REQUEST",
    public fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export type ActionResult<T = void> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; code?: string; fieldErrors?: Record<string, string[]> };

export const ok = <T,>(data: T, message?: string): ActionResult<T> => ({ ok: true, data, message });

/**
 * Wraps a server action body: converts AppError / ZodError into a typed result,
 * logs unexpected errors and returns a generic message (no internals leaked).
 * Re-throws Next.js control-flow errors (redirect/notFound).
 */
export async function action<T>(fn: () => Promise<T>, successMessage?: string): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn(), message: successMessage };
  } catch (e) {
    if (isNextControlFlow(e)) throw e;
    if (e instanceof AppError) return { ok: false, error: e.message, code: e.code, fieldErrors: e.fieldErrors };
    if (e instanceof z.ZodError) {
      const fieldErrors = z.flattenError(e).fieldErrors as Record<string, string[]>;
      return { ok: false, error: "Please check the highlighted fields.", code: "VALIDATION", fieldErrors };
    }
    console.error("[action] unexpected error", e);
    globalThis.__plkReportError?.(e, { source: "action", extra: { action: fn.name || undefined } });
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

function isNextControlFlow(e: unknown) {
  const digest = (e as { digest?: string } | null)?.digest;
  return typeof digest === "string" && (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_HTTP_ERROR_FALLBACK") || digest === "NEXT_NOT_FOUND");
}

/** Parse FormData / object with a zod schema; throws ZodError (handled by `action`). */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  if (input instanceof FormData) input = formDataToObject(input);
  return schema.parse(input);
}

export function formDataToObject(fd: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of fd.entries()) {
    if (k.startsWith("$ACTION")) continue;
    if (k.endsWith("[]")) {
      const key = k.slice(0, -2);
      ((out[key] as unknown[]) ??= []).push(v);
    } else out[k] = v;
  }
  return out;
}
