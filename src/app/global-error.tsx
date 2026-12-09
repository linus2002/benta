"use client";

import { useEffect } from "react";
import { reportClientError } from "@/components/monitoring/report";

/** Last-resort boundary when the root layout itself fails. Renders its own document (no global CSS). */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    if (!error.digest) reportClientError(error, { kind: "global" });
  }, [error]);
  return (
    <html lang="en-PH">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, textAlign: "center", padding: 24 }}>
        <title>Something went wrong · Palengke</title>
        <div>
          <h1 style={{ fontSize: 22 }}>Something went wrong</h1>
          <p style={{ color: "#555" }}>We&apos;ve been notified. Please try again.</p>
          {error.digest && <p style={{ fontFamily: "monospace", fontSize: 12, color: "#777" }}>Reference: {error.digest}</p>}
          <button onClick={() => retry()} style={{ marginTop: 12, padding: "8px 16px", borderRadius: 8, border: 0, background: "#0f766e", color: "#fff", cursor: "pointer" }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
