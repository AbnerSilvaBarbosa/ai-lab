import "server-only";
import { generateText, isStepCount, tool } from "ai";
import { L3_SYSTEM, MAX_MODEL_CALLS, MRR_TOOLS } from "@/core/bench/mrr";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import type { BenchImpl } from "@/core/bench/types";
import { benchModel } from "./model";

// Nível 3: as 3 tools neutras viram tool() do AI SDK. Erro de tool volta para o modelo sozinho.
const tools = {
  consultarAssinaturas: tool({ ...MRR_TOOLS.consultarAssinaturas, inputSchema: MRR_TOOLS.consultarAssinaturas.input }),
  calcular: tool({ ...MRR_TOOLS.calcular, inputSchema: MRR_TOOLS.calcular.input }),
  formatarMoeda: tool({ ...MRR_TOOLS.formatarMoeda, inputSchema: MRR_TOOLS.formatarMoeda.input }),
};

export const l3: BenchImpl["l3"] = async ({ model, question, signal }) => {
  const result = await generateText({
    model: benchModel(model),
    system: L3_SYSTEM,
    prompt: question,
    tools,
    stopWhen: isStepCount(MAX_MODEL_CALLS),
    temperature: 0,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    abortSignal: signal,
  });
  return {
    text: result.text,
    usage: { input: result.totalUsage.inputTokens ?? 0, output: result.totalUsage.outputTokens ?? 0 },
    tools: result.steps.flatMap((s) => s.toolCalls.map((c) => c.toolName)),
    steps: result.steps.length,
  };
};
