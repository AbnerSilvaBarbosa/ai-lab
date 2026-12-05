import "server-only";
import { generateText, NoObjectGeneratedError, Output } from "ai";
import { L2_SYSTEM, l2Prompt, SALE_SCHEMA } from "@/core/bench/sales";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import type { BenchImpl } from "@/core/bench/types";
import { benchModel } from "./model";

// Nível 2: Output.object valida com o schema Zod. O AI SDK não tem retry de schema: o laço é nosso.
export const l2: BenchImpl["l2"] = async ({ model, line, signal }) => {
  const usage = { input: 0, output: 0 };
  for (let attempt = 1; ; attempt++) {
    try {
      const result = await generateText({
        model: benchModel(model),
        system: L2_SYSTEM,
        prompt: l2Prompt(line),
        output: Output.object({ schema: SALE_SCHEMA }),
        temperature: 0,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        abortSignal: signal,
      });
      usage.input += result.usage.inputTokens ?? 0;
      usage.output += result.usage.outputTokens ?? 0;
      return { data: result.output, usage, attempts: attempt };
    } catch (error) {
      if (!NoObjectGeneratedError.isInstance(error) || attempt >= 3) throw error;
      usage.input += error.usage?.inputTokens ?? 0;
      usage.output += error.usage?.outputTokens ?? 0;
    }
  }
};
