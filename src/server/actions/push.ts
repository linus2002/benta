"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { action, AppError } from "@/server/errors";
import { requireUser } from "@/server/auth/guards";
import { rateLimit } from "@/server/rate-limit";
import { removeSubscription, saveSubscription, sendPushToUser } from "@/server/notifications/push";

const subscription = z.object({
  endpoint: z.url().max(1000).refine((u) => u.startsWith("https://"), "Push endpoints must be HTTPS"),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});

export async function savePushSubscriptionAction(sub: unknown) {
  return action(async () => {
    const me = await requireUser();
    await rateLimit("push-sub", me.id, 20, 3600);
    const ua = (await headers()).get("user-agent")?.slice(0, 200) ?? null;
    await saveSubscription(me.id, subscription.parse(sub), ua);
  }, "Notifications turned on for this device");
}

export async function removePushSubscriptionAction(endpoint: string) {
  return action(async () => {
    const me = await requireUser();
    await removeSubscription(me.id, z.string().max(1000).parse(endpoint));
  }, "Notifications turned off for this device");
}

export async function testPushAction() {
  return action(async () => {
    const me = await requireUser();
    await rateLimit("push-test", me.id, 5, 600);
    const n = await sendPushToUser(me.id, { title: "Palengke", body: "Notifications are working on this device 🎉", link: "/account/settings" });
    if (!n) throw new AppError("No device is subscribed. Turn notifications on first.", "CONFLICT");
    return n;
  }, "Test notification sent");
}
