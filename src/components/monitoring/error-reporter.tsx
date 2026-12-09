"use client";

import { useEffect } from "react";
import { reportClientError } from "./report";

/** Catches uncaught errors and rejected promises in the browser and sends them to Admin → Errors. */
export function ErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => reportClientError(e.error ?? e.message, { kind: "uncaught" });
    const onRejection = (e: PromiseRejectionEvent) => reportClientError(e.reason, { kind: "unhandledrejection" });
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
