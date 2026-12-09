"use server";

import { z } from "zod";
import { action, parse } from "@/server/errors";
import { getCurrentUser } from "@/server/auth/session";
import { rateLimit } from "@/server/rate-limit";
import { askAssistant } from "@/server/ai/assistant";

const input = z.object({
  message: z.string().trim().min(1, "Ask me something!").max(1000),
  conversationId: z.string().max(64).nullish(),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2000) })).max(20).optional(),
});

export async function askAssistantAction(raw: z.input<typeof input>) {
  return action(async () => {
    const v = parse(input, raw);
    const me = await getCurrentUser();
    await rateLimit("assistant", me?.id ?? null, me ? 30 : 10, 300);
    // History from the client is only used for guests; signed-in users' history is loaded server-side.
    return askAssistant(me?.id ?? null, { message: v.message, conversationId: v.conversationId, history: me ? undefined : v.history });
  });
}
