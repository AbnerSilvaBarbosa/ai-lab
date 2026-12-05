import "server-only";
import { LangfuseExporter } from "@mastra/langfuse";
import { Mastra } from "@mastra/core";
import { Agent } from "@mastra/core/agent";
import type { RequestContext } from "@mastra/core/request-context";
import { createTool } from "@mastra/core/tools";
import { Observability } from "@mastra/observability";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import { MAX_MODEL_CALLS } from "@/core/bench/mrr";
import { STRESS_MODEL_RETRIES, STRESS_QUESTION, STRESS_SYSTEM, stressTools } from "@/core/bench/stress";
import type { BenchImpl } from "@/core/bench/types";
import { langfuseConfig } from "@/engines/bench-langfuse";
import { contextFor, modelFromContext, type BenchContext } from "./model";

// Nível 10: as tools dependem da execução (runId, taxa de falha), então vêm do requestContext (tools dinâmicas).
// O maxRetries do Agent é 0 por padrão (com 30% de falhas, 5 de 30 caíram): configuramos 2, igual ao AI SDK.
// Trace no Langfuse pelo exporter do Mastra, que só vale para agentes registrados numa instância Mastra.
type StressContext = BenchContext & { runId: string; toolFailRate: number };

const makeAgent = () =>
  new Agent({
    id: "bench-stress",
    name: "Analista (stress)",
    instructions: STRESS_SYSTEM,
    model: modelFromContext,
    maxRetries: STRESS_MODEL_RETRIES,
    tools: ({ requestContext }: { requestContext: RequestContext<BenchContext> }) => {
      const ctx = requestContext as unknown as RequestContext<StressContext>;
      const t = stressTools(ctx.get("runId"), ctx.get("toolFailRate"));
      return {
        consultarAssinaturas: createTool({ id: "consultarAssinaturas", ...t.consultarAssinaturas, inputSchema: t.consultarAssinaturas.input }),
        calcular: createTool({ id: "calcular", ...t.calcular, inputSchema: t.calcular.input }),
        registrarRelatorio: createTool({ id: "registrarRelatorio", ...t.registrarRelatorio, inputSchema: t.registrarRelatorio.input }),
      };
    },
  });

const plain = makeAgent();
let traced: Agent | null | undefined;
function tracedAgent() {
  if (traced !== undefined) return traced;
  const cfg = langfuseConfig();
  if (!cfg) return (traced = null);
  const mastra = new Mastra({
    agents: { stress: makeAgent() },
    observability: new Observability({ configs: { langfuse: { serviceName: "ai-lab-bench", exporters: [new LangfuseExporter({ ...cfg, realtime: true })] } } }),
  });
  return (traced = mastra.getAgent("stress"));
}

export const l10: BenchImpl["l10"] = async ({ model, runId, toolFailRate, trace, signal }) => {
  const requestContext = contextFor(model) as unknown as RequestContext<StressContext>;
  requestContext.set("runId", runId);
  requestContext.set("toolFailRate", toolFailRate);
  const agent = (trace && tracedAgent()) || plain;
  const result = await agent.generate(STRESS_QUESTION, {
    requestContext,
    modelSettings: { temperature: 0, maxOutputTokens: MAX_OUTPUT_TOKENS },
    maxSteps: MAX_MODEL_CALLS,
    abortSignal: signal,
  });
  return {
    // result.text junta o texto de todos os passos (nível 3); a resposta é o texto do último passo.
    text: result.steps.at(-1)?.text || result.text,
    usage: { input: result.usage?.inputTokens ?? 0, output: result.usage?.outputTokens ?? 0 },
    tools: result.toolCalls.map((c) => c.payload.toolName),
  };
};
