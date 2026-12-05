import "server-only";
import { ambiguousIds, csvTable, NF_CASES, scoreNf } from "@/core/bench/nf";
import type { BenchImpl } from "@/core/bench/types";
import type { LevelOutcome } from "./types";

// Nível 6: roda o pipeline de NF do framework num lote e confere o CSV final e as recusas contra o gabarito.
export async function runL6(impl: BenchImpl, caseId: string, model: string, signal?: AbortSignal): Promise<LevelOutcome> {
  const c = NF_CASES.find((x) => x.id === caseId);
  if (!c) throw new Error(`caso ${caseId} não existe`);
  const r = await impl.l6({ model, csv: c.csv, signal });
  const score = scoreNf(r, c);
  return {
    ...score,
    usage: r.usage,
    output: r.csv,
    extra: { llmCalls: r.llmCalls },
    trace: `${r.steps.join(" → ")} · ${r.llmCalls} chamada(s) ao LLM · ${r.rejected.length} recusada(s)`,
    detail: { kind: "pipeline", input: csvTable(c.csv), output: csvTable(r.csv), rejected: r.rejected, llmIds: ambiguousIds(c.csv), steps: r.steps, truth: c.truth },
  };
}
