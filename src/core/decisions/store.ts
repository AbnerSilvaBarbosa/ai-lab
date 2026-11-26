import "server-only";
import { obsDb } from "@/core/observability/store";
import type { DecisionRun } from "./types";

/*
 * Cada decisão vira linhas em `ai_obs.decisions` (uma por pergunta), com o gabarito quando há.
 * Dá para comparar motores por SQL depois, além do que a tela mostra ao vivo.
 */

let warned = false;

export async function saveDecision(run: DecisionRun, opts: { runId: string; itemId: string; gold?: Record<string, string> }) {
  const at = new Date().toISOString();
  const ids = Object.keys(run.answers);
  const rows = (ids.length ? ids : [""]).map((qid) => {
    const a = run.answers[qid];
    const gold = opts.gold?.[qid] ?? "";
    return {
      run_id: opts.runId,
      engine: run.engine,
      model: run.model,
      item_id: opts.itemId,
      question_id: qid,
      pick: a?.pick ?? "",
      gold,
      correct: a && gold ? (a.pick === gold ? 1 : 0) : null,
      confidence: a?.confidence ?? 0,
      route: a?.route ?? "",
      ms: run.ms,
      error: run.error ?? "",
      created_at: at,
    };
  });
  try {
    await obsDb().insert({ table: "decisions", values: rows, format: "JSONEachRow" });
  } catch (e) {
    if (!warned) console.warn("[decisões] não gravou no ClickHouse:", e instanceof Error ? e.message : e);
    warned = true;
  }
}
