import type { Instrumentation } from "next";

/** Wires server errors into the built-in monitor (Admin → Errors). Node runtime only. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { captureError } = await import("@/server/monitoring/errors");
  // Server actions catch their own errors (to show a friendly message); they report through this hook.
  globalThis.__plkReportError = (err, ctx) => void captureError(err, ctx);
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { captureError } = await import("@/server/monitoring/errors");
  const digest = typeof err === "object" && err && "digest" in err ? String((err as { digest: unknown }).digest) : undefined;
  await captureError(err, {
    source: "server",
    path: request.path.split("?")[0],
    method: request.method,
    digest,
    extra: { routePath: context.routePath, routeType: context.routeType, renderSource: "renderSource" in context ? context.renderSource : undefined },
  });
};
