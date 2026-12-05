import "server-only";
import { streamText } from "ai";
import { L1_SYSTEM } from "@/core/bench/chat";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import type { BenchImpl } from "@/core/bench/types";
import { benchModel } from "./model";

// Nível 1: chat em stream. Trocar de modelo = trocar o id passado para benchModel(...).
export const l1: BenchImpl["l1"] = async function* ({ model, prompt, signal }) {
  const result = streamText({ model: benchModel(model), system: L1_SYSTEM, prompt, temperature: 0, maxOutputTokens: MAX_OUTPUT_TOKENS, abortSignal: signal });
  for await (const text of result.textStream) yield { type: "text", text };
  const usage = await result.usage;
  yield { type: "usage", usage: { input: usage.inputTokens ?? 0, output: usage.outputTokens ?? 0 } };
};
