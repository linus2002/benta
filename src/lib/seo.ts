import { site } from "@/config/site";

/** Absolute base URL for canonical links, sitemaps and structured data. */
export function siteUrl() {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export const absUrl = (path: string) => (/^https?:\/\//.test(path) ? path : `${siteUrl()}${path.startsWith("/") ? "" : "/"}${path}`);

/** Plain-text snippet for meta descriptions (markdown/whitespace collapsed). */
export function metaDescription(text: string | null | undefined, fallback = site.description) {
  const t = (text ?? "").replace(/[#*_`>\[\]]/g, "").replace(/\s+/g, " ").trim();
  if (!t) return fallback;
  return t.length > 158 ? t.slice(0, 155).replace(/\s+\S*$/, "") + "…" : t;
}

/** Areas that should never appear in search results. */
export const PRIVATE_PATHS = ["/account", "/seller", "/admin", "/rider", "/checkout", "/cart", "/messages", "/notifications", "/pay", "/api", "/files", "/forgot-password", "/reset-password"];
