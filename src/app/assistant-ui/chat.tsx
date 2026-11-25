"use client";

import { AssistantRuntimeProvider } from "@assistant-ui/react";
import { AssistantChatTransport, useChatRuntime } from "@assistant-ui/ai-sdk";
import { useState } from "react";
import { Thread } from "@/components/assistant-ui/thread";
import { getSettings } from "@/lib/settings-store";

export function AssistantUIChat() {
  // `body` é uma função: lê modelo/engine do header a cada envio.
  const [transport] = useState(
    () =>
      new AssistantChatTransport({
        api: "/api/chat",
        body: () => ({ scenario: "analyst", ...getSettings() }),
      }),
  );
  const runtime = useChatRuntime({ transport });

  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <Thread />
    </AssistantRuntimeProvider>
  );
}
