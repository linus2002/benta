import type { Metadata } from "next";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { getAllSettings } from "@/server/settings";
import { PageHeader } from "@/components/common/primitives";
import { SettingsForm } from "@/components/admin/forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsAdmin() {
  await io();
  await requireAdminPage("settings.manage");
  const v = await getAllSettings();
  return (
    <div>
      <PageHeader title="Platform settings" description="Changes apply immediately and are recorded in the audit log." />
      <section className="rounded-xl border bg-card p-4 sm:p-6"><SettingsForm v={v} /></section>
      <p className="mt-4 text-xs text-muted-foreground">Payment provider keys, courier API credentials, SMS/email providers and the AI assistant key are configured through environment variables (see <code>.env.example</code>), not here, so secrets never sit in the database.</p>
    </div>
  );
}
