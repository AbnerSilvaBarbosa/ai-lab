import "server-only";
import { generateText, isStepCount, tool, type ToolSet } from "ai";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import { AGENT_IDS, AGENTS, DELEGATION_INPUT, SUPERVISOR_MAX_CALLS, SUPERVISOR_SYSTEM, type AgentId } from "@/core/bench/supervisor";
import type { BenchImpl } from "@/core/bench/types";
import { benchModel } from "./model";

// Nível 9: o AI SDK não tem "supervisor". Cada especialista vira uma tool do roteador, e o execute
// roda um generateText com as tools do especialista. O usage e a lista de agentes são somados à mão.
const toolsOf = (id: AgentId): ToolSet =>
  Object.fromEntries(Object.entries(AGENTS[id].tools).map(([name, t]) => [name, tool({ description: t.description, inputSchema: t.input, execute: t.execute })]));

export const l9: BenchImpl["l9"] = async ({ model, question, signal }) => {
  const usage = { input: 0, output: 0 };
  const agents: string[] = [];
  const add = (u: { inputTokens?: number; outputTokens?: number }) => {
    usage.input += u.inputTokens ?? 0;
    usage.output += u.outputTokens ?? 0;
  };

  const specialists = Object.fromEntries(
    AGENT_IDS.map((id) => [
      id,
      tool({
        description: AGENTS[id].description,
        inputSchema: DELEGATION_INPUT,
        execute: async ({ pedido }) => {
          agents.push(id);
          const r = await generateText({
            model: benchModel(model),
            system: AGENTS[id].system,
            prompt: pedido,
            tools: toolsOf(id),
            stopWhen: isStepCount(SUPERVISOR_MAX_CALLS),
            temperature: 0,
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            abortSignal: signal,
          });
          add(r.totalUsage);
          return r.text;
        },
      }),
    ]),
  );

  const result = await generateText({
    model: benchModel(model),
    system: SUPERVISOR_SYSTEM,
    prompt: question,
    tools: specialists,
    stopWhen: isStepCount(SUPERVISOR_MAX_CALLS),
    temperature: 0,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    abortSignal: signal,
  });
  add(result.totalUsage);
  return { text: result.text, usage, agents, steps: result.steps.length };
};
