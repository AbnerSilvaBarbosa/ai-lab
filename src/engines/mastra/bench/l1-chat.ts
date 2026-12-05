import "server-only";
import { Agent } from "@mastra/core/agent";
import { L1_SYSTEM } from "@/core/bench/chat";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import type { BenchImpl } from "@/core/bench/types";
import { contextFor, modelFromContext } from "./model";

// Nível 1: um Agent com o modelo resolvido por pedido (requestContext). Trocar de modelo = outro id.
const chatAgent = new Agent({ id: "bench-chat", name: "Chat", instructions: L1_SYSTEM, model: modelFromContext });

export const l1: BenchImpl["l1"] = async function* ({ model, prompt, signal }) {
  const stream = await chatAgent.stream(prompt, {
    requestContext: contextFor(model),
    modelSettings: { temperature: 0, maxOutputTokens: MAX_OUTPUT_TOKENS },
    abortSignal: signal,
  });
  for await (const text of stream.textStream) yield { type: "text", text };
  const usage = await stream.usage;
  yield { type: "usage", usage: { input: usage.inputTokens ?? 0, output: usage.outputTokens ?? 0 } };
};
