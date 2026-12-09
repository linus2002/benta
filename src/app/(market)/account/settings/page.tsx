import type { Metadata } from "next";
import { requireUserPage } from "@/server/auth/guards";
import { db } from "@/server/db";
import { PageHeader } from "@/components/common/primitives";
import { PasswordForm, ProfileForm } from "@/components/account/settings-forms";
import { PhoneVerification } from "@/components/auth/recovery-forms";
import { DeviceSettings } from "@/components/pwa/device-settings";
import { logoutAction } from "@/server/auth/actions";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const user = await requireUserPage("/account/settings");
  const u = await db.user.findUniqueOrThrow({ where: { id: user.id }, include: { profile: true } });
  return (
    <div className="space-y-6">
      <PageHeader title="Account settings" description={u.email} />
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-4 font-semibold">Profile</h2>
        <ProfileForm initial={{ name: u.name, phone: u.phone, avatarUrl: u.avatarUrl, bio: u.profile?.bio ?? null, notifyEmail: u.profile?.notifyEmail ?? true, notifySms: u.profile?.notifySms ?? false, marketingOptIn: u.profile?.marketingOptIn ?? true }} />
      </section>
      <section id="device" className="scroll-mt-24 rounded-xl border bg-card p-5">
        <h2 className="mb-3 font-semibold">This device</h2>
        <DeviceSettings vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null} />
      </section>
      <section id="phone" className="scroll-mt-24 rounded-xl border bg-card p-5">
        <h2 className="mb-1 font-semibold">Mobile verification</h2>
        <p className="mb-4 text-sm text-muted-foreground">A verified number lets you log in with an SMS code and pay with Cash on Delivery.</p>
        <PhoneVerification phone={u.phone} verified={!!u.phoneVerifiedAt} />
      </section>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-1 font-semibold">Password</h2>
        <p className="mb-4 text-sm text-muted-foreground">Changing your password signs you out on all other devices.</p>
        <PasswordForm />
      </section>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="mb-3 font-semibold">Session</h2>
        <form action={logoutAction}><Button variant="outline" type="submit">Log out</Button></form>
      </section>
    </div>
  );
}
