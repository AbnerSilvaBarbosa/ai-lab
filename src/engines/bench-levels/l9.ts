import "server-only";
import { routedOk, scoreSupervisor, SUPERVISOR_CASES } from "@/core/bench/supervisor";
import type { BenchImpl } from "@/core/bench/types";
import type { LevelOutcome } from "./types";

/*
 * Nível 9: o supervisor responde a pergunta delegando aos especialistas.
 * ok = os números certos na resposta. O roteamento sai à parte em agentsOk
 * (1 = acionou pelo menos os especialistas esperados; fora de escopo: nenhum).
 */
export async function runL9(impl: BenchImpl, caseId: string, model: string, signal?: AbortSignal): Promise<LevelOutcome> {
  const c = SUPERVISOR_CASES.find((x) => x.id === caseId);
  if (!c) throw new Error(`caso ${caseId} não existe`);
  const r = await impl.l9({ model, question: c.label, signal });
  const score = scoreSupervisor(r.text, c);
  return {
    ...score,
    usage: r.usage,
    output: r.text,
    extra: { agents: r.agents.length, agentsOk: routedOk(r.agents, c) ? 1 : 0, steps: r.steps },
    trace: `supervisor → ${r.agents.join(", ") || "ninguém"}`,
    detail: { kind: "supervisor", question: c.label, agents: r.agents, calls: [], answer: r.text },
  };
}
