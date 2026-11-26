import "server-only";
import { obsDb } from "@/core/observability/store";
import type { PromptVersion } from "../types";
import type { PromptStore } from "./types";

/*
 * Registro feito à mão no nosso ClickHouse (database ai_obs):
 * - prompt_versions: versões imutáveis (só INSERT).
 * - prompt_labels: cada movimento do rótulo é uma linha; vale a mais recente (argMax).
 */

const iso = (ms: number) => new Date(ms).toISOString();

async function rows<T>(query: string, params: Record<string, unknown>): Promise<T[]> {
  const rs = await obsDb().query({ query, format: "JSONEachRow", query_params: params });
  return rs.json<T>();
}

const COLS = "prompt_id, version, template, note, toUnixTimestamp64Milli(created_at) AS created_at";

async function productionVersion(id: string) {
  const r = await rows<{ version: number }>(
    `SELECT argMax(version, updated_at) AS version FROM prompt_labels
     WHERE prompt_id = {id:String} AND label = 'production' GROUP BY prompt_id`,
    { id },
  );
  return r[0]?.version ?? null;
}

async function get(id: string, version: number) {
  const r = await rows<PromptVersion>(
    `SELECT ${COLS} FROM prompt_versions WHERE prompt_id = {id:String} AND version = {v:UInt32} LIMIT 1`,
    { id, v: version },
  );
  return r[0] ?? null;
}

export const clickhouseStore: PromptStore = {
  id: "clickhouse",
  missingConfig: () => [],

  async list(id) {
    const [versions, production] = await Promise.all([
      rows<PromptVersion>(`SELECT ${COLS} FROM prompt_versions WHERE prompt_id = {id:String} ORDER BY version DESC`, { id }),
      productionVersion(id),
    ]);
    return { versions, production };
  },

  get,

  async getProduction(id) {
    const v = await productionVersion(id);
    return v ? get(id, v) : null;
  },

  async create(id, template, note) {
    const [{ next }] = await rows<{ next: number }>(
      "SELECT max(version) + 1 AS next FROM prompt_versions WHERE prompt_id = {id:String}",
      { id },
    );
    const v: PromptVersion = { prompt_id: id, version: next || 1, template, note, created_at: Date.now() };
    await obsDb().insert({ table: "prompt_versions", format: "JSONEachRow", values: [{ ...v, created_at: iso(v.created_at!) }] });
    return v;
  },

  async publish(id, version) {
    await obsDb().insert({
      table: "prompt_labels",
      format: "JSONEachRow",
      values: [{ prompt_id: id, label: "production", version, updated_at: iso(Date.now()) }],
    });
  },
};
