import type { Metadata } from "next";
import Link from "next/link";
import { Bike } from "lucide-react";
import { requireUserPage } from "@/server/auth/guards";
import { db } from "@/server/db";
import { PageHeader } from "@/components/common/primitives";
import { RiderApplicationForm } from "@/components/account/onboarding-forms";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Become a rider" };

export default async function RidePage() {
  const user = await requireUserPage("/account/ride");
  const [profile, u] = await Promise.all([
    db.riderProfile.findUnique({ where: { userId: user.id } }),
    db.user.findUniqueOrThrow({ where: { id: user.id }, select: { phone: true } }),
  ]);
  if (profile)
    return (
      <div className="rounded-xl border bg-card p-6 text-center">
        <Bike className="mx-auto size-10 text-primary" />
        <h1 className="mt-3 text-xl font-semibold">{profile.isApproved ? "You're an approved rider" : "Application under review"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{profile.isApproved ? "Go online in the rider app to receive delivery offers." : "We're verifying your documents. You'll get a notification once approved."}</p>
        {profile.isApproved && <Link href="/rider" className={buttonVariants({ className: "mt-4" })}>Open rider app</Link>}
      </div>
    );
  return (
    <div className="space-y-6">
      <PageHeader title="Deliver with Palengke" description="Earn per delivery on your own schedule. Accept offers near you, get paid weekly." />
      <section className="rounded-xl border bg-card p-5">
        <RiderApplicationForm phone={u.phone} />
      </section>
    </div>
  );
}
