"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sandboxPayAction } from "@/server/actions/buyer";

export function SandboxPayButtons({ paymentId }: { paymentId: string }) {
  const [pending, start] = useTransition();
  const go = (outcome: "paid" | "failed") =>
    start(async () => {
      const r = await sandboxPayAction(paymentId, outcome);
      if (r && !r.ok) toast.error(r.error);
    });
  return (
    <div className="grid gap-2">
      <Button size="lg" disabled={pending} onClick={() => go("paid")}>
        {pending && <Loader2 className="animate-spin" />} Approve payment
      </Button>
      <Button size="lg" variant="outline" disabled={pending} onClick={() => go("failed")}>
        Decline payment
      </Button>
    </div>
  );
}
