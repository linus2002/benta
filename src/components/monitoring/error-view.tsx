"use client";

import Link from "next/link";
import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { reportClientError } from "./report";

/** Shared body for error.tsx boundaries: friendly message, retry, and a reference code for support. */
export function ErrorView({ error, retry, home = "/" }: { error: Error & { digest?: string }; retry: () => void; home?: string }) {
  useEffect(() => {
    // Server errors carry a digest and were already recorded on the server.
    if (!error.digest) reportClientError(error, { kind: "boundary" });
  }, [error]);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center">
      <TriangleAlert className="size-10 text-sale" />
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-sm text-muted-foreground">We&apos;ve been notified and are looking into it. Try again, or come back in a few minutes.</p>
      {error.digest && <p className="font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>}
      <div className="mt-2 flex gap-2">
        <Button onClick={() => retry()}>Try again</Button>
        <Link href={home} className={buttonVariants({ variant: "outline" })}>Go home</Link>
      </div>
    </div>
  );
}
