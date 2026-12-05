import "server-only";
import { csvTable, NF_CASES, scoreNf } from "@/core/bench/nf";
import type { BenchImpl } from "@/core/bench/types";
import type { LevelOutcome } from "./types";

/*
 * Nível 7: o pipeline pausa para aprovação humana. O executor:
 *   1. start → o framework roda até a pausa e grava o estado no Postgres;
 *   2. o "humano" aprova as sugestões do LLM, corrigindo pelo gabarito quando ele errou;
 *   3. resume → o framework retoma SÓ do Postgres (objetos novos, como depois de um restart) e gera o CSV.
 */
export async function runL7(impl: BenchImpl, caseId: string, model: string, signal?: AbortSignal): Promise<LevelOutcome> {
  const c = NF_CASES.find((x) => x.id === caseId);
  if (!c) throw new Error(`caso ${caseId} não existe`);
  const runId = crypto.randomUUID();

  const started = await impl.l7.start({ model, csv: c.csv, runId, signal });
  const decisions = started.pending.map((p) => ({ id: p.id, gateway: c.truth[p.id] ?? p.gateway }));
  const agree = started.pending.filter((p) => p.gateway === c.truth[p.id]).length;

  const t0 = performance.now();
  const done = await impl.l7.resume({ model, runId, decisions, signal });
  const resumeMs = Math.round(performance.now() - t0);

  const score = scoreNf(done, c);
  const fixed = started.pending.length - agree;
  return {
    ...score,
    usage: { input: started.usage.input + done.usage.input, output: started.usage.output + done.usage.output },
    output: done.csv,
    extra: { pending: started.pending.length, resumeMs, llmAgree: started.pending.length ? agree / started.pending.length : 1 },
    trace: `pausou com ${started.pending.length} linha(s) · humano corrigiu ${fixed} · retomou do Postgres em ${resumeMs} ms`,
    detail: { kind: "hitl", runId, pending: started.pending, decisions, output: csvTable(done.csv), rejected: done.rejected, resumeMs },
  };
}
