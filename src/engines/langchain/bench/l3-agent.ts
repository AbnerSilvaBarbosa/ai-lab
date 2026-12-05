import "server-only";
import { AIMessage, createAgent, createMiddleware, modelCallLimitMiddleware, tool, ToolMessage } from "langchain";
import { L3_SYSTEM, MAX_MODEL_CALLS, MRR_TOOLS } from "@/core/bench/mrr";
import type { BenchImpl } from "@/core/bench/types";
import { chatModel, sumUsage } from "./model";

// Nível 3: as 3 tools neutras viram tool() do LangChain e o createAgent (um grafo do LangGraph)
// faz o laço. Se a tool lança erro, o ToolNode devolve um ToolMessage com status "error" ao modelo.
const tools = [
  tool(MRR_TOOLS.consultarAssinaturas.execute, { name: "consultarAssinaturas", description: MRR_TOOLS.consultarAssinaturas.description, schema: MRR_TOOLS.consultarAssinaturas.input }),
  tool(MRR_TOOLS.calcular.execute, { name: "calcular", description: MRR_TOOLS.calcular.description, schema: MRR_TOOLS.calcular.input }),
  tool(MRR_TOOLS.formatarMoeda.execute, { name: "formatarMoeda", description: MRR_TOOLS.formatarMoeda.description, schema: MRR_TOOLS.formatarMoeda.input }),
];

// O createAgent carimba name: "model" nas respostas da IA e o ToolNode põe o nome da tool nos resultados;
// o ChatOpenAI reenvia esses nomes no histórico. O OpenRouter ignora; o OpenCode Go recusa ao traduzir para
// a API nativa do GPT e do Claude ("cannot preserve named conversation participants").
// O middleware tira os nomes da cópia que vai ao modelo (o estado do agente fica como está).
const unnamed = (m: unknown) =>
  AIMessage.isInstance(m) && m.name ? new AIMessage({ ...m.lc_kwargs, name: undefined })
  : ToolMessage.isInstance(m) && m.name ? new ToolMessage({ content: m.content, tool_call_id: m.tool_call_id, status: m.status, id: m.id })
  : m;
export const unnamedHistory = createMiddleware({
  name: "UnnamedHistory",
  wrapModelCall: (request, handler) => handler({ ...request, messages: request.messages.map(unnamed) as typeof request.messages }),
});

export const l3: BenchImpl["l3"] = async ({ model, question, signal }) => {
  const agent = createAgent({
    model: chatModel(model),
    tools,
    systemPrompt: L3_SYSTEM,
    middleware: [unnamedHistory, modelCallLimitMiddleware({ runLimit: MAX_MODEL_CALLS, exitBehavior: "end" })],
  });
  // recursionLimit conta passos do grafo (cada tool é um passo): folga para o teto de chamadas ao modelo valer.
  const result = await agent.invoke({ messages: [{ role: "user", content: question }] }, { signal, recursionLimit: 100 });
  const aiMessages = result.messages.filter((m): m is AIMessage => m.type === "ai");
  return {
    text: result.messages.at(-1)?.text ?? "",
    usage: sumUsage(aiMessages),
    tools: aiMessages.flatMap((m) => (m.tool_calls ?? []).map((c) => c.name)),
    steps: aiMessages.length,
  };
};
