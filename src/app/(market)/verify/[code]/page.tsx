import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { AlertTriangle, BadgeCheck, ShieldCheck, ShieldX } from "lucide-react";
import { verifyAuthenticityCode } from "@/server/engagement/service";
import { rateLimit } from "@/server/rate-limit";
import { clientIp } from "@/server/auth/session";
import { buttonVariants } from "@/components/ui/button";
import { format } from "date-fns";

export const metadata: Metadata = { title: "Authenticity check", robots: { index: false } };

export default async function VerifyCodePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let r: Awaited<ReturnType<typeof verifyAuthenticityCode>> | null = null;
  let limited = false;
  try {
    await rateLimit("verify", clientIp(await headers()), 20, 600);
    r = await verifyAuthenticityCode(decodeURIComponent(code).slice(0, 40));
  } catch {
    limited = true;
  }
  return (
    <div className="container-page max-w-lg py-10">
      <div className="rounded-2xl border bg-card p-6 text-center">
        {limited ? (
          <p className="text-sm text-sale">Too many checks from your network. Please try again later.</p>
        ) : r?.valid ? (
          <>
            <ShieldCheck className="mx-auto size-14 text-success" />
            <h1 className="mt-3 text-xl font-semibold">Authentic product</h1>
            <p className="mt-1 text-sm text-muted-foreground">This code matches a verified product on Palengke.</p>
            <div className="mt-4 rounded-xl bg-surface p-4 text-left text-sm">
              <p className="font-medium">{r.product.name}</p>
              <p className="flex items-center gap-1 text-muted-foreground">Sold by {r.product.store.name}{r.product.store.isOfficial && <BadgeCheck className="size-4 text-primary" />}</p>
              <p className="mt-2 text-xs text-muted-foreground">Checked {r.verifiedCount} time(s){r.firstVerifiedAt ? ` · first on ${format(r.firstVerifiedAt, "MMM d, yyyy")}` : ""}</p>
            </div>
            {r.warning && <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-left text-xs text-amber-900"><AlertTriangle className="size-4 shrink-0" />{r.warning}</p>}
            <Link href={`/product/${r.product.slug}`} className={buttonVariants({ variant: "outline", className: "mt-4" })}>View product</Link>
          </>
        ) : (
          <>
            <ShieldX className="mx-auto size-14 text-sale" />
            <h1 className="mt-3 text-xl font-semibold">{r && "status" in r ? "Not verified" : "Code not found"}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {r && "status" in r ? "This product's authenticity has not been verified by Palengke." : "We couldn't find this code. Double-check it, or report the seller if you suspect a counterfeit."}
            </p>
            <Link href="/verify" className={buttonVariants({ variant: "outline", className: "mt-4" })}>Try another code</Link>
          </>
        )}
      </div>
    </div>
  );
}
