import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { db } from "@/server/db";
import { PAYMENT_METHOD_LABEL } from "@/lib/integrations/payments/types";
import { SandboxPayButtons } from "./buttons";
import { peso } from "@/lib/money";

export const metadata: Metadata = { title: "Sandbox payment", robots: { index: false } };

/**
 * Development-only test gateway. The buyer explicitly approves or declines; the outcome is
 * delivered via the signed webhook handler (same path as real providers). 404 in production.
 */
export default async function SandboxPayPage({ params }: { params: Promise<{ paymentId: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { paymentId } = await params;
  const user = await requireUserPage(`/pay/sandbox/${paymentId}`);
  const payment = await db.payment.findFirst({
    where: { id: paymentId, provider: "sandbox", checkout: { userId: user.id } },
    include: { checkout: { select: { id: true, orders: { select: { number: true } } } } },
  });
  if (!payment) notFound();
  const done = payment.status !== "PENDING";

  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-100 p-4">
      <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center gap-2 bg-amber-400 px-5 py-2 text-xs font-semibold text-amber-950">
          <FlaskConical className="size-4" /> SANDBOX — TEST MODE · NO REAL MONEY
        </div>
        <div className="space-y-4 p-6">
          <div>
            <p className="text-sm text-slate-500">Paying with</p>
            <p className="text-lg font-semibold">{PAYMENT_METHOD_LABEL[payment.method]}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="text-sm text-slate-500">Amount due</p>
            <p className="text-3xl font-semibold tabular-nums">{peso(payment.amount)}</p>
            <p className="mt-1 text-xs text-slate-500">Orders: {payment.checkout.orders.map((o) => o.number).join(", ")}</p>
          </div>
          {done ? (
            <div className="space-y-3 text-center text-sm">
              <p>This payment is already <b>{payment.status.toLowerCase()}</b>.</p>
              <Link href={`/checkout/complete/${payment.checkout.id}`} className="text-primary underline">View order status</Link>
            </div>
          ) : (
            <SandboxPayButtons paymentId={payment.id} />
          )}
          <p className="text-center text-[11px] text-slate-400">Configure PAYMENTS_PROVIDER=paymongo with live/test keys to use a real gateway.</p>
        </div>
      </div>
    </div>
  );
}
