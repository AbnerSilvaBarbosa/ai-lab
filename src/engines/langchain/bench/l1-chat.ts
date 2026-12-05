import "server-only";
import { L1_SYSTEM } from "@/core/bench/chat";
import type { BenchImpl } from "@/core/bench/types";
import { chatModel } from "./model";

// Nível 1: o chat model direto, em stream. Trocar de modelo = outro id no ChatOpenRouter.
export const l1: BenchImpl["l1"] = async function* ({ model, prompt, signal }) {
  const stream = await chatModel(model).stream(
    [
      { role: "system", content: L1_SYSTEM },
      { role: "user", content: prompt },
    ],
    { signal },
  );
  let usage = { input: 0, output: 0 };
  for await (const chunk of stream) {
    if (chunk.text) yield { type: "text", text: chunk.text };
    // o uso chega no último pedaço (streamUsage: true por padrão)
    if (chunk.usage_metadata) usage = { input: chunk.usage_metadata.input_tokens, output: chunk.usage_metadata.output_tokens };
  }
  yield { type: "usage", usage };
};
