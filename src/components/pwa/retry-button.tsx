"use client";

import { Button } from "@/components/ui/button";

export function RetryButton() {
  return <Button onClick={() => location.reload()}>Try again</Button>;
}
