import "server-only";
import { OpenTelemetry } from "@ai-sdk/otel";
import { generateText, isStepCount, tool } from "ai";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import { MAX_MODEL_CALLS } from "@/core/bench/mrr";
import { STRESS_MODEL_RETRIES, STRESS_QUESTION, STRESS_SYSTEM, stressTools } from "@/core/bench/stress";
import type { BenchImpl } from "@/core/bench/types";
import { langfuseProvider } from "@/engines/bench-langfuse";
import { benchModel } from "./model";

// Nível 10: o agente do nível 3 com a tool que falha e a tool com efeito colateral. Erro de tool volta ao
// modelo sozinho; maxRetries (padrão 2) repete chamadas ao modelo que deram 429/500.
// Trace no Langfuse pela integração OpenTelemetry do AI SDK 7 (@ai-sdk/otel).
export const l10: BenchImpl["l10"] = async ({ model, runId, toolFailRate, trace, signal }) => {
  const t = stressTools(runId, toolFailRate);
  const provider = trace ? langfuseProvider() : null;
  const result = await generateText({
    model: benchModel(model),
    system: STRESS_SYSTEM,
    prompt: STRESS_QUESTION,
    tools: {
      consultarAssinaturas: tool({ ...t.consultarAssinaturas, inputSchema: t.consultarAssinaturas.input }),
      calcular: tool({ ...t.calcular, inputSchema: t.calcular.input }),
      registrarRelatorio: tool({ ...t.registrarRelatorio, inputSchema: t.registrarRelatorio.input }),
    },
    stopWhen: isStepCount(MAX_MODEL_CALLS),
    temperature: 0,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    maxRetries: STRESS_MODEL_RETRIES,
    abortSignal: signal,
    runtimeContext: { runId },
    ...(provider && {
      telemetry: {
        functionId: "bench-l10-ai-sdk",
        integrations: [new OpenTelemetry({ tracer: provider.getTracer("ai-lab-bench"), agentSpanName: "functionId", usage: true, headers: false })],
      },
    }),
  });
  return {
    text: result.text,
    usage: { input: result.totalUsage.inputTokens ?? 0, output: result.totalUsage.outputTokens ?? 0 },
    tools: result.steps.flatMap((s) => s.toolCalls.map((c) => c.toolName)),
  };
};
