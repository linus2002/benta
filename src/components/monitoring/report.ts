/** Browser → /api/errors. Deduplicated per page load, best-effort, never throws. */
const sent = new Set<string>();

export function reportClientError(err: unknown, extra?: Record<string, unknown>) {
  try {
    const e = err instanceof Error ? err : new Error(typeof err === "string" ? err : JSON.stringify(err ?? "Unknown error"));
    // Errors from browser extensions and benign browser noise aren't ours to fix.
    if (/chrome-extension:|moz-extension:|safari-extension:/.test(e.stack ?? "") || /ResizeObserver loop|Script error\.?$/.test(e.message)) return;
    const key = `${e.name}:${e.message}`;
    if (sent.has(key) || sent.size > 20) return;
    sent.add(key);
    const body = JSON.stringify({ name: e.name, message: e.message.slice(0, 1000), stack: e.stack?.slice(0, 6000), path: location.pathname, ...extra });
    if (!(navigator.sendBeacon?.("/api/errors", new Blob([body], { type: "application/json" })))) {
      void fetch("/api/errors", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    // ignore
  }
}
