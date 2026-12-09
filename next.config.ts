import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Pages are personalised & stock/price-sensitive, so they render at request time behind
    // loading.tsx Suspense boundaries. Only validate instant navigation where a segment opts in.
    instantInsights: { validationLevel: "manual-warning" },
  },
  async headers() {
    // The service worker must be re-checked on every visit so updates roll out.
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }] }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
