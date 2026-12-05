import "server-only";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { PostgresStore } from "@langchain/langgraph-checkpoint-postgres/store";
import { AIMessage, createAgent, createMiddleware, HumanMessage, tool, ToolMessage, type BaseMessage, type ToolRuntime } from "langchain";
import { z } from "zod";
import { BENCH_DB_URL } from "@/core/bench/db";
import { L4_MAX_STEPS, L4_PROFILE_TEMPLATE, L4_SYSTEM, PROFILE_TOOL, profilePrompt, WINDOW } from "@/core/bench/memory";
import type { BenchImpl } from "@/core/bench/types";
import { chatModel, sumUsage } from "./model";

// Nível 4: duas peças do LangGraph no Postgres (schema "l4"). O checkpointer guarda a thread
// inteira; o store guarda o perfil por usuário, entre threads. A janela e o perfil no prompt
// ficam num middleware, e a gravação do perfil é uma tool que lê o store pelo runtime.
const checkpointer = PostgresSaver.fromConnString(BENCH_DB_URL, { schema: "l4" });
const store = new PostgresStore({ connectionOptions: BENCH_DB_URL, schema: "l4" });
const ready = Promise.all([checkpointer.setup(), store.setup()]);

const contextSchema = z.object({ userId: z.string() });
const PERFIL_NS = (userId: string) => ["perfil", userId];

// runtime.store vem tipado como o BaseStore chave-valor do @langchain/core (sem put/get por namespace),
// embora seja o store do LangGraph: grava direto na mesma instância.
const atualizarPerfil = tool(
  async ({ perfil }, runtime: ToolRuntime<unknown, z.infer<typeof contextSchema>>) => {
    await store.put(PERFIL_NS(runtime.context.userId), "perfil", { texto: perfil });
    return "ok";
  },
  { name: PROFILE_TOOL.name, description: PROFILE_TOOL.description, schema: z.object({ perfil: z.string().describe("O perfil inteiro, em Markdown") }) },
);

// Sem nomes no histórico: o OpenCode Go recusa `name` ao traduzir para GPT e Claude (ver nível 3).
const unnamed = (m: BaseMessage) =>
  AIMessage.isInstance(m) && m.name ? new AIMessage({ ...m.lc_kwargs, name: undefined })
  : ToolMessage.isInstance(m) && m.name ? new ToolMessage({ content: m.content, tool_call_id: m.tool_call_id, status: m.status, id: m.id })
  : m;

// Janela igual nos três: as últimas WINDOW mensagens ANTERIORES ao turno, começando numa do usuário
// (sem resultado de tool órfão); o turno atual (pergunta e passos de tool) vai inteiro.
const windowOf = (prior: BaseMessage[]) => {
  const recent = prior.slice(-WINDOW);
  const start = recent.findIndex((m) => HumanMessage.isInstance(m));
  return start < 0 ? [] : recent.slice(start);
};
const memoryMiddleware = createMiddleware({
  name: "WindowAndProfile",
  contextSchema,
  wrapModelCall: async (request, handler) => {
    const item = await request.runtime.store?.get(PERFIL_NS(request.runtime.context.userId), "perfil");
    const perfil = (item?.value.texto as string | undefined) ?? L4_PROFILE_TEMPLATE;
    const turn = request.messages.findLastIndex((m) => HumanMessage.isInstance(m));
    return handler({
      ...request,
      messages: [...windowOf(request.messages.slice(0, turn)), ...request.messages.slice(turn)].map(unnamed),
      systemMessage: request.systemMessage.concat(`\n\n${profilePrompt(perfil)}`),
    });
  },
});

export const l4: BenchImpl["l4"] = async ({ model, userId, threadId, message, signal }) => {
  await ready;
  const perfil = ((await store.get(PERFIL_NS(userId), "perfil"))?.value.texto as string | undefined) ?? L4_PROFILE_TEMPLATE;
  const agent = createAgent({ model: chatModel(model), tools: [atualizarPerfil], systemPrompt: L4_SYSTEM, contextSchema, middleware: [memoryMiddleware], checkpointer, store });
  const result = await agent.invoke(
    { messages: [{ role: "user", content: message }] },
    // cada passo do agente são ~2 nós do grafo
    { configurable: { thread_id: threadId }, context: { userId }, signal, recursionLimit: L4_MAX_STEPS * 2 + 1 },
  );
  // O estado traz a thread inteira; o turno atual começa na última mensagem do usuário.
  const turnStart = result.messages.findLastIndex((m) => HumanMessage.isInstance(m));
  const turn = result.messages.slice(turnStart);
  return {
    text: result.messages.at(-1)?.text ?? "",
    usage: sumUsage(turn.filter((m) => AIMessage.isInstance(m))),
    // Para a tela: o perfil e a janela que o middleware pôs no contexto deste turno.
    context: { profile: perfil, window: windowOf(result.messages.slice(0, turnStart)).map(toContext) },
  };
};

export const l4Profile: BenchImpl["l4Profile"] = async ({ userId }) => {
  await ready;
  return ((await store.get(PERFIL_NS(userId), "perfil"))?.value.texto as string | undefined) ?? null;
};

/** Para a tela: texto da mensagem ("→ tool" nas chamadas, "← tool" nos resultados). */
const toContext = (m: BaseMessage) => ({
  role: HumanMessage.isInstance(m) ? "user" : ToolMessage.isInstance(m) ? "tool" : "assistant",
  text: ToolMessage.isInstance(m)
    ? `← ${m.name ?? "tool"}`
    : [m.text, ...(AIMessage.isInstance(m) ? (m.tool_calls ?? []).map((c) => `→ ${c.name}`) : [])].filter(Boolean).join(" "),
});
