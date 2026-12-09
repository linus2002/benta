import { notFound, redirect } from "next/navigation";
import { io } from "next/cache";
import { requireAdminPage } from "@/server/auth/guards";
import { getDispute } from "@/server/admin/ops";

/** Disputes are handled on the order page (full context: items, timeline, refunds). */
export default async function DisputeRedirect({ params }: { params: Promise<{ id: string }> }) {
  await io();
  await requireAdminPage("disputes.manage");
  const d = await getDispute((await params).id);
  if (!d) notFound();
  redirect(`/admin/orders/${d.order.id}#dispute`);
}
