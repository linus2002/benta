import type { Metadata } from "next";
import { io } from "next/cache";
import { getCurrentUser } from "@/server/auth/session";
import { assistantProvider, latestConversation } from "@/server/ai/assistant";
import { PageHeader } from "@/components/common/primitives";
import { AssistantChat } from "@/components/assistant/assistant-chat";

export const metadata: Metadata = { title: "Shopping assistant" };

export default async function AssistantPage() {
  await io();
  const user = await getCurrentUser();
  const convo = user ? await latestConversation(user.id) : null;
  return (
    <div className="container-page max-w-4xl py-6">
      <PageHeader title="Shopping assistant" description="Describe what you need — budget, use, who it's for — and get product picks from the catalog." />
      <AssistantChat initial={convo?.turns ?? []} conversationId={convo?.id ?? null} loggedIn={!!user} provider={assistantProvider()} />
    </div>
  );
}
