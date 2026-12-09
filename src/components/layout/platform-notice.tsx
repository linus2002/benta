import { io } from "next/cache";
import { getSetting } from "@/server/settings";

/** Admin-set notice (Settings → maintenance message), shown above the header on market pages. */
export async function PlatformNotice() {
  await io();
  const msg = await getSetting("platform.maintenanceMessage");
  if (!msg) return null;
  return <div role="status" className="bg-rating/20 px-4 py-2 text-center text-sm text-amber-900">{msg}</div>;
}
