import "server-only";
import { createClient, type ClickHouseClient } from "@clickhouse/client";
import type {
  ObsByModel,
  ObsByTool,
  ObsOverview,
  ObsPoint,
  ObsRange,
  ObsRunDetail,
  ObsSummary,
  RunRecord,
  StepRecord,
  ToolRecord,
} from "./types";

/*
 * Gravação e leitura da observabilidade no ClickHouse (database `ai_obs`).
 * Usa um usuário próprio (`ai_obs`): grava e lê só aqui. A IA nunca vê essas tabelas.
 */

let client: ClickHouseClient | undefined;
/** Cliente do database `ai_obs` (observabilidade + registro de prompts). */
export function obsDb() {
  client ??= createClient({
    url: process.env.CLICKHOUSE_URL ?? "http://localhost:8123",
    username: process.env.OBS_CLICKHOUSE_USER ?? "ai_obs",
    password: process.env.OBS_CLICKHOUSE_PASSWORD ?? "ai_obs",
    database: "ai_obs",
    clickhouse_settings: { date_time_input_format: "best_effort" },
  });
  return client;
}

const iso = (ms: number) => new Date(ms).toISOString();

let warned = false;

/** Grava um run inteiro (run + passos + ferramentas). Nunca derruba o chat: erro vira aviso no log. */
export async function saveRun(run: RunRecord, steps: StepRecord[], tools: ToolRecord[]) {
  try {
    await Promise.all([
      obsDb().insert({ table: "runs", format: "JSONEachRow", values: [{ ...run, started_at: iso(run.started_at), ended_at: iso(run.ended_at) }] }),
      steps.length &&
        obsDb().insert({ table: "steps", format: "JSONEachRow", values: steps.map((s) => ({ ...s, started_at: iso(s.started_at) })) }),
      tools.length &&
        obsDb().insert({ table: "tool_calls", format: "JSONEachRow", values: tools.map((t) => ({ ...t, started_at: iso(t.started_at) })) }),
    ]);
  } catch (error) {
    if (!warned) {
      warned = true;
      console.warn(
        "[observabilidade] não consegui gravar no ClickHouse (rode clickhouse/init/04-observabilidade.sql):",
        error instanceof Error ? error.message : error,
      );
    }
  }
}

/* ------------------------------------------------------------------ Leitura */

const RANGES: Record<ObsRange, { where: string; bucketS: number }> = {
  "1h": { where: "started_at >= now64(3) - INTERVAL 1 HOUR", bucketS: 60 },
  "24h": { where: "started_at >= now64(3) - INTERVAL 24 HOUR", bucketS: 3600 },
  "7d": { where: "started_at >= now64(3) - INTERVAL 7 DAY", bucketS: 6 * 3600 },
  all: { where: "1", bucketS: 86400 },
};

export function parseRange(v: string | null): ObsRange {
  return v === "1h" || v === "7d" || v === "all" ? v : "24h";
}

async function rows<T>(query: string, params: Record<string, unknown> = {}): Promise<T[]> {
  const rs = await obsDb().query({ query, format: "JSONEachRow", query_params: params });
  return rs.json<T>();
}

const RUN_COLS = `call_id, chat_id, turn, kind, engine, scenario, prompt_version, prompt_store, source, provider, model,
  toUnixTimestamp64Milli(started_at) AS started_at, toUnixTimestamp64Milli(ended_at) AS ended_at,
  duration_ms, ttft_ms, status, error, finish_reason, steps, input_tokens, output_tokens,
  reasoning_tokens, cached_tokens, total_tokens, cost_usd, tools, prompt, output`;

export async function getOverview(range: ObsRange, chatId?: string): Promise<ObsOverview> {
  const { bucketS } = RANGES[range];
  const where = `${RANGES[range].where}${chatId ? " AND chat_id = {chat:String}" : ""}`;
  const p = chatId ? { chat: chatId } : {};

  const [summary, byModel, byTool, series, runs] = await Promise.all([
    rows<ObsSummary>(
      `SELECT count() AS runs, uniqExact(chat_id) AS chats, countIf(status = 'error') AS errors,
        sum(input_tokens) AS input_tokens, sum(output_tokens) AS output_tokens,
        sum(reasoning_tokens) AS reasoning_tokens, sum(cached_tokens) AS cached_tokens,
        sum(total_tokens) AS total_tokens, sum(cost_usd) AS cost_usd,
        round(quantile(0.5)(duration_ms)) AS p50_ms, round(quantile(0.95)(duration_ms)) AS p95_ms,
        round(avg(ttft_ms)) AS avg_ttft_ms, sum(length(tools)) AS tool_calls
       FROM runs WHERE ${where}`,
      p,
    ),
    rows<ObsByModel>(
      `SELECT r.model AS model, count() AS runs, sum(r.input_tokens) AS input_tokens,
        sum(r.output_tokens) AS output_tokens, sum(r.cached_tokens) AS cached_tokens, sum(r.cost_usd) AS cost_usd,
        round(quantile(0.5)(r.duration_ms)) AS p50_ms, round(avgIf(s.tps, s.tps > 0), 1) AS avg_tps
       FROM (SELECT * FROM runs WHERE ${where}) AS r
       LEFT JOIN (SELECT call_id, avgIf(output_tps, output_tps > 0) AS tps FROM steps GROUP BY call_id) AS s
         ON s.call_id = r.call_id
       GROUP BY r.model ORDER BY runs DESC`,
      p,
    ),
    rows<ObsByTool>(
      `SELECT tool_name, count() AS calls, countIf(status = 'error') AS errors, countIf(status = 'client') AS client,
        round(avgIf(duration_ms, status != 'client')) AS avg_ms,
        round(quantileIf(0.95)(duration_ms, status != 'client')) AS p95_ms
       FROM tool_calls
       WHERE call_id IN (SELECT call_id FROM runs WHERE ${where})
       GROUP BY tool_name ORDER BY calls DESC`,
      p,
    ),
    rows<ObsPoint>(
      `SELECT toUnixTimestamp(toStartOfInterval(started_at, INTERVAL ${bucketS} SECOND)) * 1000 AS ts,
        sum(input_tokens) AS input_tokens, sum(output_tokens) AS output_tokens, count() AS runs
       FROM runs WHERE ${where} GROUP BY ts ORDER BY ts`,
      p,
    ),
    rows<RunRecord>(`SELECT ${RUN_COLS} FROM runs WHERE ${where} ORDER BY started_at DESC LIMIT 200`, p),
  ]);

  return {
    range,
    bucketMs: bucketS * 1000,
    summary: nanToNull(summary[0]),
    byModel: byModel.map(nanToNull),
    byTool: byTool.map(nanToNull),
    series,
    runs,
  };
}

export async function getRunDetail(callId: string): Promise<ObsRunDetail | null> {
  const p = { id: callId };
  const [run, steps, tools] = await Promise.all([
    rows<RunRecord>(`SELECT ${RUN_COLS} FROM runs WHERE call_id = {id:String} LIMIT 1`, p),
    rows<StepRecord>(
      `SELECT call_id, step, model, toUnixTimestamp64Milli(started_at) AS started_at, duration_ms, response_ms,
        ttft_ms, output_tps, input_tokens, output_tokens, reasoning_tokens, cached_tokens, cost_usd,
        finish_reason, tool_calls, text
       FROM steps WHERE call_id = {id:String} ORDER BY step`,
      p,
    ),
    rows<ToolRecord>(
      `SELECT call_id, step, tool_call_id, tool_name, toUnixTimestamp64Milli(started_at) AS started_at,
        duration_ms, status, input, output, error
       FROM tool_calls WHERE call_id = {id:String} ORDER BY step, started_at`,
      p,
    ),
  ]);
  return run[0] ? { run: run[0], steps, tools } : null;
}

/** avg/quantile de conjunto vazio voltam NaN (ou null); normalizamos para null. */
function nanToNull<T extends object>(o: T): T {
  return Object.fromEntries(
    Object.entries(o).map(([k, v]) => [k, typeof v === "number" && Number.isNaN(v) ? null : v]),
  ) as T;
}
