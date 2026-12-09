import type { MetadataRoute } from "next";
import { PRIVATE_PATHS, siteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  // Keep non-production deployments (previews, staging) out of search engines.
  if (process.env.APP_ENV && process.env.APP_ENV !== "production") return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Search result pages are endless filter combinations: let crawlers use the sitemap instead.
      disallow: [...PRIVATE_PATHS, "/search", "/compare", "/assistant"],
    },
    sitemap: `${siteUrl()}/sitemap.xml`,
    host: siteUrl(),
  };
}
