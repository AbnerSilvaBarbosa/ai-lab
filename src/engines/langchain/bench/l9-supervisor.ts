import "server-only";
import { AIMessage, createAgent, createMiddleware, modelCallLimitMiddleware, tool, ToolMessage } from "langchain";
import { AGENT_IDS, AGENTS, DELEGATION_INPUT, SUPERVISOR_MAX_CALLS, SUPERVISOR_SYSTEM, type AgentId } from "@/core/bench/supervisor";
import type { BenchImpl } from "@/core/bench/types";
import { chatModel, sumUsage } from "./model";

// Nível 9: o padrão atual da doc do LangChain v1 é "subagentes como tools": cada especialista é um
// createAgent, embrulhado numa tool() que o supervisor (outro createAgent) chama.

// Igual ao nível 3: o createAgent põe `name` nas mensagens e o OpenCode Go recusa com GPT e Claude.
const unnamed = (m: unknown) =>
  AIMessage.isInstance(m) && m.name ? new AIMessage({ ...m.lc_kwargs, name: undefined })
  : ToolMessage.isInstance(m) && m.name ? new ToolMessage({ content: m.content, tool_call_id: m.tool_call_id, status: m.status, id: m.id })
  : m;
const unnamedHistory = createMiddleware({
  name: "UnnamedHistory",
  wrapModelCall: (request, handler) => handler({ ...request, messages: request.messages.map(unnamed) as typeof request.messages }),
});
const limits = () => [unnamedHistory, modelCallLimitMiddleware({ runLimit: SUPERVISOR_MAX_CALLS, exitBehavior: "end" })];

const toolsOf = (id: AgentId) =>
  Object.entries(AGENTS[id].tools).map(([name, t]) => tool(t.execute, { name, description: t.description, schema: t.input }));

export const l9: BenchImpl["l9"] = async ({ model, question, signal }) => {
  const ais: AIMessage[] = [];
  const agents: string[] = [];
  const isAi = (m: { type: string }): m is AIMessage => m.type === "ai";

  const specialists = AGENT_IDS.map((id) => {
    const agent = createAgent({ model: chatModel(model), tools: toolsOf(id), systemPrompt: AGENTS[id].system, middleware: limits() });
    return tool(
      async ({ pedido }) => {
        agents.push(id);
        const r = await agent.invoke({ messages: [{ role: "user", content: pedido }] }, { signal, recursionLimit: 100 });
        ais.push(...r.messages.filter(isAi));
        return r.messages.at(-1)?.text ?? "";
      },
      { name: id, description: AGENTS[id].description, schema: DELEGATION_INPUT },
    );
  });

  const supervisor = createAgent({ model: chatModel(model), tools: specialists, systemPrompt: SUPERVISOR_SYSTEM, middleware: limits() });
  const result = await supervisor.invoke({ messages: [{ role: "user", content: question }] }, { signal, recursionLimit: 100 });
  const own = result.messages.filter(isAi);
  return { text: result.messages.at(-1)?.text ?? "", usage: sumUsage([...own, ...ais]), agents, steps: own.length };
};
