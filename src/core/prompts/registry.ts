import "server-only";
import { obsDb } from "@/core/observability/store";
import { PROMPT_VARIABLES, SCENARIOS, getScenario, type Scenario } from "@/core/scenarios";
import { DEFAULT_PROMPT_STORE, isPromptStoreId, type PromptStoreId } from "./catalog";
import { getStore } from "./stores";
import type { PromptStore } from "./stores/types";
import type { PromptOverview, PromptVersion, ResolvedPrompt, VersionStats } from "./types";

/*
 * Registro de prompts, independente da ferramenta (ClickHouse, Langfuse, PromptLayer, Braintrust).
 *
 * - Versões imutáveis (1, 2, 3...). Editar = criar a próxima.
 * - O rótulo "production" aponta para a versão que o chat usa. Publicar ou fazer
 *   rollback = mover o rótulo. Nenhum deploy é necessário.
 * - A v1 nasce do texto que está no código (src/core/scenarios). Se o registro cair
 *   ou não estiver configurado, o chat usa esse texto e segue funcionando.
 * - A versão de produção fica em cache por 5 s (cada store, cada prompt).
 */

export function resolveStoreId(v: unknown): PromptStoreId {
  if (isPromptStoreId(v)) return v;
  const env = process.env.PROMPT_STORE;
  return isPromptStoreId(env) ? env : DEFAULT_PROMPT_STORE;
}

/* ------------------------------------------------------------------ Semente (v1 = código) */

const seeding = new Map<string, Promise<void>>();

/** Se o prompt ainda não existe no registro, grava a v1 (texto do código) e publica. */
function ensureSeed(store: PromptStore, s: Scenario) {
  const key = `${store.id}:${s.id}`;
  if (!seeding.has(key)) {
    seeding.set(
      key,
      (async () => {
        const { versions } = await store.list(s.id);
        if (versions.length) return;
        const v = await store.create(s.id, s.defaultTemplate, "Versão inicial (veio do código)");
        await store.publish(s.id, v.version);
      })().catch((e) => {
        seeding.delete(key); // tenta de novo na próxima
        throw e;
      }),
    );
  }
  return seeding.get(key)!;
}

function usable(store: PromptStore) {
  const missing = store.missingConfig();
  if (missing.length) throw new Error(`Configure no .env.local: ${missing.join(", ")}`);
}

/* ------------------------------------------------------------------ Leitura */

const prodCache = new Map<string, { at: number; v: PromptVersion }>();

async function productionPrompt(store: PromptStore, s: Scenario) {
  const key = `${store.id}:${s.id}`;
  const hit = prodCache.get(key);
  if (hit && Date.now() - hit.at < 5000) return hit.v;
  usable(store);
  await ensureSeed(store, s);
  const v = await store.getProduction(s.id);
  if (v) prodCache.set(key, { at: Date.now(), v });
  return v;
}

/** Troca {{variavel}} pelo valor. Variável desconhecida fica como está (a tela avisa). */
export function render(template: string, vars: Record<string, string>) {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => vars[k] ?? m);
}

/**
 * Texto final do prompt para uma chamada:
 * `template` (rascunho do sandbox) > `version` pedida > versão de produção > texto do código.
 */
export async function resolvePrompt(
  s: Scenario,
  opts: { store?: PromptStoreId; version?: number; template?: string } = {},
): Promise<ResolvedPrompt> {
  const vars = await s.variables();
  if (opts.template) return { text: render(opts.template, vars), version: 0 };
  const store = getStore(opts.store ?? resolveStoreId(undefined));
  try {
    const v = opts.version ? (usable(store), await store.get(s.id, opts.version)) : await productionPrompt(store, s);
    if (v) return { text: render(v.template, vars), version: v.version };
  } catch (error) {
    console.warn(`[prompts:${store.id}] indisponível, usando o texto do código:`, error instanceof Error ? error.message : error);
  }
  return { text: render(s.defaultTemplate, vars), version: null };
}

async function versionStats(storeId: string, promptId: string) {
  try {
    const rs = await obsDb().query({
      query: `SELECT ifNull(prompt_version, 0) AS version, count() AS runs, countIf(source = 'sandbox') AS sandbox_runs,
          countIf(status = 'error') AS errors, round(avg(total_tokens)) AS avg_tokens,
          round(avg(duration_ms)) AS avg_ms, sum(cost_usd) AS cost_usd
        FROM runs WHERE scenario = {id:String} AND prompt_store = {store:String} AND prompt_version IS NOT NULL
        GROUP BY version`,
      format: "JSONEachRow",
      query_params: { id: promptId, store: storeId },
    });
    return new Map((await rs.json<VersionStats>()).map((x) => [x.version, x]));
  } catch {
    return new Map<number, VersionStats>();
  }
}

export async function getOverview(promptId: string, storeId: PromptStoreId): Promise<PromptOverview> {
  const s = getScenario(promptId);
  const store = getStore(storeId);
  const base = {
    promptId: s.id,
    label: s.label,
    store: store.id,
    consoleLink: store.consoleLink?.(s.id),
    missingConfig: store.missingConfig(),
    variables: PROMPT_VARIABLES,
  };
  try {
    usable(store);
    await ensureSeed(store, s);
    const [{ versions, production }, stats] = await Promise.all([store.list(s.id), versionStats(store.id, s.id)]);
    return {
      ...base,
      production,
      versions: versions.map((v) => ({ ...v, stats: stats.get(v.version) })),
      draftStats: stats.get(0),
      persisted: true,
    };
  } catch (error) {
    return {
      ...base,
      error: error instanceof Error ? error.message : String(error),
      production: null,
      versions: [{ prompt_id: s.id, version: 1, template: s.defaultTemplate, note: "Texto do código (registro indisponível)", created_at: null }],
      persisted: false,
    };
  }
}

/** Texto final de um template (para "ver o prompt que o modelo recebe"). */
export async function preview(promptId: string, template: string) {
  const s = getScenario(promptId);
  return render(template, await s.variables());
}

/* ------------------------------------------------------------------ Escrita */

export async function createVersion(promptId: string, storeId: PromptStoreId, template: string, note: string) {
  const s = getScenario(promptId);
  const store = getStore(storeId);
  usable(store);
  await ensureSeed(store, s);
  return store.create(s.id, template, note);
}

/** Publica (ou faz rollback): aponta "production" para `version`. */
export async function publish(promptId: string, storeId: PromptStoreId, version: number) {
  const s = getScenario(promptId);
  const store = getStore(storeId);
  usable(store);
  if (!(await store.get(s.id, version))) throw new Error(`Versão ${version} não existe`);
  await store.publish(s.id, version);
  prodCache.delete(`${store.id}:${s.id}`);
}

/** Lido na hora da chamada (não no carregamento do módulo). */
export function isPromptId(id: string) {
  return SCENARIOS.some((s) => s.id === id);
}
