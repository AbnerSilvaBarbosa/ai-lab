import "server-only";
import { Agent } from "@mastra/core/agent";
import { createTool } from "@mastra/core/tools";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import { AGENT_IDS, AGENTS, SUPERVISOR_MAX_CALLS, SUPERVISOR_SYSTEM, type AgentId } from "@/core/bench/supervisor";
import type { BenchImpl } from "@/core/bench/types";
import { contextFor, modelFromContext } from "./model";

// Nível 9: supervisor nativo do Mastra 1.x. Os especialistas entram em `agents` e viram tools
// "agent-<id>" que o supervisor chama sozinho (o .network() está deprecado). O requestContext
// é copiado para cada delegação, então os especialistas usam o mesmo modelo do pedido.
const settings = { maxSteps: SUPERVISOR_MAX_CALLS, modelSettings: { temperature: 0, maxOutputTokens: MAX_OUTPUT_TOKENS } };

const specialist = (id: AgentId) =>
  new Agent({
    id,
    name: id,
    description: AGENTS[id].description,
    instructions: AGENTS[id].system,
    model: modelFromContext,
    tools: Object.fromEntries(Object.entries(AGENTS[id].tools).map(([name, t]) => [name, createTool({ id: name, description: t.description, inputSchema: t.input, execute: t.execute })])),
    defaultOptions: settings,
  });

const supervisor = new Agent({
  id: "bench-supervisor",
  name: "Supervisor",
  instructions: SUPERVISOR_SYSTEM,
  model: modelFromContext,
  agents: Object.fromEntries(AGENT_IDS.map((id) => [id, specialist(id)])),
});

export const l9: BenchImpl["l9"] = async ({ model, question, signal }) => {
  const usage = { input: 0, output: 0 };
  const agents: string[] = [];
  const result = await supervisor.generate(question, {
    requestContext: contextFor(model),
    ...settings,
    abortSignal: signal,
    // O usage do supervisor não inclui o dos especialistas: cada delegação traz o seu no hook.
    delegation: {
      onDelegationComplete: ({ primitiveId, result: r }) => {
        agents.push(primitiveId);
        usage.input += r.usage?.inputTokens ?? 0;
        usage.output += r.usage?.outputTokens ?? 0;
      },
    },
  });
  usage.input += result.usage?.inputTokens ?? 0;
  usage.output += result.usage?.outputTokens ?? 0;
  return { text: result.text, usage, agents, steps: result.steps.length };
};
