import "server-only";
import { CallbackHandler } from "@langfuse/langchain";
import { createAgent, modelCallLimitMiddleware, tool, type AIMessage } from "langchain";
import { MAX_MODEL_CALLS } from "@/core/bench/mrr";
import { STRESS_MODEL_RETRIES, STRESS_QUESTION, STRESS_SYSTEM, stressTools } from "@/core/bench/stress";
import type { BenchImpl } from "@/core/bench/types";
import { langfuseProvider } from "@/engines/bench-langfuse";
import { unnamedHistory } from "./l3-agent";
import { chatModel, sumUsage } from "./model";

// Nível 10: o ChatOpenAI repete 6 vezes por padrão; usamos 2, igual nos três. Erro de tool vira ToolMessage
// com status "error" para o modelo. Trace no Langfuse pelo CallbackHandler (@langfuse/langchain).
export const l10: BenchImpl["l10"] = async ({ model, runId, toolFailRate, trace, signal }) => {
  const t = stressTools(runId, toolFailRate);
  const agent = createAgent({
    model: chatModel(model, { maxRetries: STRESS_MODEL_RETRIES }),
    tools: [
      tool(t.consultarAssinaturas.execute, { name: "consultarAssinaturas", description: t.consultarAssinaturas.description, schema: t.consultarAssinaturas.input }),
      tool(t.calcular.execute, { name: "calcular", description: t.calcular.description, schema: t.calcular.input }),
      tool(t.registrarRelatorio.execute, { name: "registrarRelatorio", description: t.registrarRelatorio.description, schema: t.registrarRelatorio.input }),
    ],
    systemPrompt: STRESS_SYSTEM,
    middleware: [unnamedHistory, modelCallLimitMiddleware({ runLimit: MAX_MODEL_CALLS, exitBehavior: "end" })],
  });
  const callbacks = trace && langfuseProvider() ? [new CallbackHandler({ sessionId: runId, tags: ["bench-l10"] })] : [];
  const result = await agent.invoke({ messages: [{ role: "user", content: STRESS_QUESTION }] }, { signal, recursionLimit: 100, callbacks });
  const ai = result.messages.filter((m): m is AIMessage => m.type === "ai");
  return { text: result.messages.at(-1)?.text ?? "", usage: sumUsage(ai), tools: ai.flatMap((m) => (m.tool_calls ?? []).map((c) => c.name)) };
};
