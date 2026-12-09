import "server-only";
import { redirect } from "next/navigation";
import { db } from "@/server/db";
import { requireUserPage } from "@/server/auth/guards";

/** Page guard: signed-in user with the RIDER role and an approved rider profile. */
export async function riderPage(next = "/rider") {
  const user = await requireUserPage(next);
  if (!user.roles.includes("RIDER")) redirect("/account/ride");
  const profile = await db.riderProfile.findUnique({ where: { userId: user.id } });
  if (!profile?.isApproved) redirect("/account/ride");
  return { user, profile };
}
