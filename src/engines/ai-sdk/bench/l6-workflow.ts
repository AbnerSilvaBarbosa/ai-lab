import "server-only";
import { generateText, Output } from "ai";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import {
  assignGateways, isAmbiguous, NF_CLASSIFY_SCHEMA, NF_CLASSIFY_SYSTEM, nfClassifyPrompt, parseCsv, toFinalCsv, validateRows,
  type Gateway, type NfLine,
} from "@/core/bench/nf";
import type { BenchImpl, Usage } from "@/core/bench/types";
import { benchModel } from "./model";

// Nível 6: o AI SDK não tem workflow; o pipeline é TypeScript puro, uma função depois da outra.
// O "branch" é um if: só as linhas sem origem vão ao LLM, em paralelo (Promise.all).

/** Classifica as linhas ambíguas: uma chamada por linha. */
export async function classify(model: string, lines: NfLine[], signal?: AbortSignal) {
  const usage: Usage = { input: 0, output: 0 };
  const results = await Promise.all(
    lines.map(async (l) => {
      const r = await generateText({
        model: benchModel(model),
        system: NF_CLASSIFY_SYSTEM,
        prompt: nfClassifyPrompt(l),
        output: Output.object({ schema: NF_CLASSIFY_SCHEMA }),
        temperature: 0,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        abortSignal: signal,
      });
      usage.input += r.usage.inputTokens ?? 0;
      usage.output += r.usage.outputTokens ?? 0;
      return { id: l.id, ...r.output };
    }),
  );
  return { results, usage };
}

export const l6: BenchImpl["l6"] = async ({ model, csv, signal }) => {
  const steps = ["ler", "validar"];
  const { valid, rejected } = validateRows(parseCsv(csv));
  const ambiguous = valid.filter(isAmbiguous);
  let decided: Record<string, Gateway> = {};
  let usage: Usage = { input: 0, output: 0 };
  if (ambiguous.length) {
    steps.push("classificar");
    const c = await classify(model, ambiguous, signal);
    decided = Object.fromEntries(c.results.map((r) => [r.id, r.gateway]));
    usage = c.usage;
  }
  steps.push("gerar-csv");
  return { csv: toFinalCsv(assignGateways(valid, decided)), rejected, llmCalls: ambiguous.length, usage, steps };
};
