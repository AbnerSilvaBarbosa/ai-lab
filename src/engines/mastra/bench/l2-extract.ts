import "server-only";
import { Agent } from "@mastra/core/agent";
import { L2_SYSTEM, l2Prompt, SALE_SCHEMA } from "@/core/bench/sales";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import type { BenchImpl } from "@/core/bench/types";
import { contextFor, modelFromContext } from "./model";

// Nível 2: structuredOutput com o schema Zod. errorStrategy "strict" lança quando o schema falha;
// o Mastra não refaz sozinho, então o laço de retry é nosso (igual ao AI SDK).
const extractor = new Agent({ id: "bench-extract", name: "Extrator de vendas", instructions: L2_SYSTEM, model: modelFromContext });

export const l2: BenchImpl["l2"] = async ({ model, line, signal }) => {
  const usage = { input: 0, output: 0 };
  for (let attempt = 1; ; attempt++) {
    try {
      const result = await extractor.generate(l2Prompt(line), {
        structuredOutput: { schema: SALE_SCHEMA, errorStrategy: "strict" },
        requestContext: contextFor(model),
        modelSettings: { temperature: 0, maxOutputTokens: MAX_OUTPUT_TOKENS },
        abortSignal: signal,
      });
      usage.input += result.usage?.inputTokens ?? 0;
      usage.output += result.usage?.outputTokens ?? 0;
      return { data: result.object, usage, attempts: attempt };
    } catch (error) {
      if (attempt >= 3 || signal?.aborted) throw error;
    }
  }
};
