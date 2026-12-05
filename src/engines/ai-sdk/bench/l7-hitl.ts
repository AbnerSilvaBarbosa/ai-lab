import "server-only";
import { assignGateways, isAmbiguous, parseCsv, toFinalCsv, validateRows, type Gateway, type NfLine } from "@/core/bench/nf";
import { benchPool } from "@/core/bench/db";
import type { BenchImpl, NfRejected } from "@/core/bench/types";
import { classify } from "./l6-workflow";

// Nível 7: o AI SDK não tem suspend/resume. A pausa é nossa: o estado vai como JSON para uma
// tabela, e retomar é reler a linha e terminar o pipeline. Nada fica em memória entre as duas chamadas.

type Paused = { valid: NfLine[]; rejected: NfRejected[] };

async function table() {
  await benchPool().query(
    "create table if not exists bench_aisdk_l7_runs (run_id text primary key, status text not null, state jsonb not null, created_at timestamptz default now(), resumed_at timestamptz)",
  );
}

export const l7: BenchImpl["l7"] = {
  async start({ model, csv, runId, signal }) {
    const { valid, rejected } = validateRows(parseCsv(csv));
    const ambiguous = valid.filter(isAmbiguous);
    const { results, usage } = ambiguous.length ? await classify(model, ambiguous, signal) : { results: [], usage: { input: 0, output: 0 } };
    await table();
    const state: Paused = { valid, rejected };
    await benchPool().query("insert into bench_aisdk_l7_runs (run_id, status, state) values ($1, 'suspended', $2)", [runId, JSON.stringify(state)]);
    return { pending: results.map((r) => ({ id: r.id, gateway: r.gateway, motivo: r.motivo })), usage };
  },

  async resume({ runId, decisions }) {
    await table();
    // update ... returning: só uma retomada ganha (aprovação clicada duas vezes não gera dois CSVs).
    const { rows } = await benchPool().query<{ state: Paused }>(
      "update bench_aisdk_l7_runs set status = 'done', resumed_at = now() where run_id = $1 and status = 'suspended' returning state",
      [runId],
    );
    if (!rows[0]) throw new Error(`run ${runId} não está pausado`);
    const { valid, rejected } = rows[0].state;
    const decided = Object.fromEntries(decisions.map((d) => [d.id, d.gateway as Gateway]));
    return { csv: toFinalCsv(assignGateways(valid, decided)), rejected, usage: { input: 0, output: 0 } };
  },
};
