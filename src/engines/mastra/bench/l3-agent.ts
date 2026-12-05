import "server-only";
import { Agent } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import { L3_SYSTEM, MAX_MODEL_CALLS, MRR_TOOLS } from "@/core/bench/mrr";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import type { BenchImpl } from "@/core/bench/types";
import { contextFor, modelFromContext } from "./model";

// Nível 3: as 3 tools neutras viram createTool() (id + inputSchema + execute). Erro de tool vira
// resultado de erro para o modelo.
const tools = {
  consultarAssinaturas: createTool({ id: "consultarAssinaturas", ...MRR_TOOLS.consultarAssinaturas, inputSchema: MRR_TOOLS.consultarAssinaturas.input }),
  calcular: createTool({ id: "calcular", ...MRR_TOOLS.calcular, inputSchema: MRR_TOOLS.calcular.input }),
  formatarMoeda: createTool({ id: "formatarMoeda", ...MRR_TOOLS.formatarMoeda, inputSchema: MRR_TOOLS.formatarMoeda.input }),
};

const analyst = new Agent({ id: "bench-mrr", name: "Analista de MRR", instructions: L3_SYSTEM, model: modelFromContext, tools });

export const l3: BenchImpl["l3"] = async ({ model, question, signal }) => {
  const result = await analyst.generate(question, {
    requestContext: contextFor(model),
    modelSettings: { temperature: 0, maxOutputTokens: MAX_OUTPUT_TOKENS },
    maxSteps: MAX_MODEL_CALLS,
    abortSignal: signal,
  });
  return {
    text: result.text,
    usage: { input: result.usage?.inputTokens ?? 0, output: result.usage?.outputTokens ?? 0 },
    tools: result.toolCalls.map((c) => c.payload.toolName),
    steps: result.steps.length,
  };
};
