import "server-only";
import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";
import { PostgresStore } from "@mastra/pg";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import { BENCH_DB_URL } from "@/core/bench/db";
import { L4_MAX_STEPS, L4_PROFILE_TEMPLATE, L4_SYSTEM, WINDOW } from "@/core/bench/memory";
import type { BenchImpl } from "@/core/bench/types";
import { contextFor, modelFromContext } from "./model";

// Nível 4: memória é nativa. PostgresStore guarda threads, mensagens e a working memory
// (tabelas mastra_* no schema "l4"); lastMessages é a janela; a working memory com scope
// "resource" vale para todas as threads do usuário e vem com a tool updateWorkingMemory pronta.
const memory = new Memory({
  storage: new PostgresStore({ id: "bench-l4", connectionString: BENCH_DB_URL, schemaName: "l4" }),
  options: {
    lastMessages: WINDOW,
    semanticRecall: false,
    workingMemory: { enabled: true, scope: "resource", template: L4_PROFILE_TEMPLATE },
  },
});

const assistant = new Agent({ id: "bench-memory", name: "Assistente com memória", instructions: L4_SYSTEM, model: modelFromContext, memory });

export const l4: BenchImpl["l4"] = async ({ model, userId, threadId, message, signal }) => {
  // Para a tela: o que a memória vai pôr no contexto deste turno (perfil + janela), lido antes da chamada.
  const [profile, recalled] = await Promise.all([
    memory.getWorkingMemory({ threadId, resourceId: userId }).catch(() => null),
    memory.recall({ threadId, resourceId: userId }).catch(() => ({ messages: [] })),
  ]);
  const result = await assistant.generate(message, {
    memory: { resource: userId, thread: threadId },
    requestContext: contextFor(model),
    modelSettings: { temperature: 0, maxOutputTokens: MAX_OUTPUT_TOKENS },
    maxSteps: L4_MAX_STEPS,
    abortSignal: signal,
  });
  // result.text junta o texto de todos os passos (ver nível 3); a resposta é o texto do último passo.
  return {
    text: result.steps.at(-1)?.text || result.text,
    usage: { input: result.usage?.inputTokens ?? 0, output: result.usage?.outputTokens ?? 0 },
    context: { profile: profile ?? L4_PROFILE_TEMPLATE, window: recalled.messages.slice(-WINDOW).map(toContext) },
  };
};

export const l4Profile: BenchImpl["l4Profile"] = ({ userId, threadId }) => memory.getWorkingMemory({ threadId, resourceId: userId }).catch(() => null);

type Part = { type: string; text?: string; toolInvocation?: { toolName?: string; state?: string } };
/** Para a tela: texto da mensagem guardada pelo Mastra ("→ tool" nas chamadas). */
const toContext = (m: { role: string; content: { parts?: Part[]; content?: string } }) => ({
  role: m.role,
  text:
    (m.content.parts ?? [])
      .map((p) => (p.type === "text" ? p.text : p.type === "tool-invocation" ? `→ ${p.toolInvocation?.toolName}` : ""))
      .filter(Boolean)
      .join(" ") || (m.content.content ?? ""),
});
