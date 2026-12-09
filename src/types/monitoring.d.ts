// Set by src/instrumentation.ts so code shared with the browser (e.g. server/errors.ts) can report without importing server-only modules.
declare global {
  var __plkReportError: ((err: unknown, ctx: { source: "server" | "client" | "action" | "job"; path?: string | null; userId?: string | null; extra?: Record<string, unknown> }) => void) | undefined;
}
export {};
