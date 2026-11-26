import "server-only";
import { obsDb } from "@/core/observability/store";
import type { PromptVersion } from "../types";
import { externalName, type PromptStore } from "./types";

/*
 * Braintrust (só nuvem; precisa de BRAINTRUST_API_KEY). REST, Authorization: Bearer.
 *   POST /v1/project                              cria/acha o projeto "ai-lab" (idempotente)
 *   PUT  /v1/prompt                               mesmo slug = nova versão (identificada por _xact_id)
 *   GET  /v1/prompt?project_id=&slug=&version=    uma versão
 *   POST /btql  (audit_log: true)                 histórico de versões (é o que o CLI `bt prompts versions` faz)
 *
 * Diferenças que a tela mostra:
 * - Versão no Braintrust é um id de transação (número enorme). Aqui viram 1, 2, 3... na ordem.
 * - Não há "mensagem de commit" na API: a nota vai em `description`, que é guardada em cada versão.
 * - "Produção" no Braintrust são os environments, que NÃO existem no plano grátis.
 *   Por padrão o ponteiro de produção fica no nosso ClickHouse (prompt_labels, id "braintrust:<prompt>").
 *   Com BRAINTRUST_ENVIRONMENTS=1 (plano Pro), usa PUT /environment-object/prompt/{id}/production.
 */

const BASE = process.env.BRAINTRUST_API_URL ?? "https://api.braintrust.dev";
const MAX_VERSIONS = 20;
const hasEnvironments = () => process.env.BRAINTRUST_ENVIRONMENTS === "1";

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${process.env.BRAINTRUST_API_KEY}`, "content-type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw Object.assign(new Error(`Braintrust ${res.status}: ${text.slice(0, 200)}`), { status: res.status });
  }
  return res.json();
}

type BtPrompt = {
  id: string;
  _xact_id: string;
  description?: string | null;
  created?: string;
  prompt_data?: { prompt?: { type: string; content?: string; messages?: { content?: string }[] } };
};

let projectId: Promise<string> | undefined;
function project() {
  projectId ??= api<{ id: string }>("/v1/project", { method: "POST", body: JSON.stringify({ name: "ai-lab" }) })
    .then((p) => p.id)
    .catch((e) => {
      projectId = undefined;
      throw e;
    });
  return projectId;
}

const slug = externalName;
const textOf = (p: BtPrompt) => p.prompt_data?.prompt?.content ?? p.prompt_data?.prompt?.messages?.map((m) => m.content ?? "").join("\n") ?? "";

async function fetchPrompt(id: string, q = ""): Promise<BtPrompt | null> {
  const r = await api<{ objects: BtPrompt[] }>(`/v1/prompt?project_id=${await project()}&slug=${slug(id)}${q}`);
  return r.objects[0] ?? null;
}

/** _xact_id de cada versão, da mais antiga para a mais nova (posição + 1 = número da versão). */
async function history(id: string): Promise<{ promptId: string; xacts: string[] } | null> {
  const latest = await fetchPrompt(id);
  if (!latest) return null;
  const r = await api<{ data: { _xact_id: string; audit_data?: { action?: string } }[] }>("/btql", {
    method: "POST",
    body: JSON.stringify({
      query: {
        from: { op: "function", name: { op: "ident", name: ["project_prompts"] }, args: [{ op: "literal", value: await project() }] },
        select: [{ op: "star" }],
        filter: { op: "eq", left: { op: "ident", name: ["id"] }, right: { op: "literal", value: latest.id } },
        sort: [{ expr: { op: "ident", name: ["_xact_id"] }, dir: "asc" }],
      },
      audit_log: true,
      use_columnstore: false,
      brainstore_realtime: true,
    }),
  });
  const xacts = [
    ...new Set(r.data.filter((row) => ["upsert", "merge"].includes(row.audit_data?.action ?? "upsert")).map((row) => String(row._xact_id))),
  ].sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1));
  return { promptId: latest.id, xacts: xacts.length ? xacts : [latest._xact_id] };
}

const toVersion = (id: string, n: number, p: BtPrompt): PromptVersion => ({
  prompt_id: id,
  version: n,
  template: textOf(p),
  note: p.description ?? "",
  created_at: null, // a API não informa a data de cada versão com segurança
});

/* --------------------------------------------- ponteiro de produção (sem environments) */

const localKey = (id: string) => `braintrust:${id}`;

async function localProduction(id: string): Promise<number | null> {
  const rs = await obsDb().query({
    query: `SELECT argMax(version, updated_at) AS version FROM prompt_labels
            WHERE prompt_id = {id:String} AND label = 'production' GROUP BY prompt_id`,
    format: "JSONEachRow",
    query_params: { id: localKey(id) },
  });
  return (await rs.json<{ version: number }>())[0]?.version ?? null;
}

async function production(id: string, h: { promptId: string; xacts: string[] }): Promise<number | null> {
  if (!hasEnvironments()) return localProduction(id);
  try {
    const p = await fetchPrompt(id, "&environment=production");
    const i = p ? h.xacts.indexOf(String(p._xact_id)) : -1;
    return i >= 0 ? i + 1 : null;
  } catch {
    return null;
  }
}

export const braintrustStore: PromptStore = {
  id: "braintrust",
  missingConfig: () => (process.env.BRAINTRUST_API_KEY ? [] : ["BRAINTRUST_API_KEY"]),

  async list(id) {
    const h = await history(id);
    if (!h) return { versions: [], production: null };
    const pid = await project();
    const recent = h.xacts.map((x, i) => ({ x, n: i + 1 })).slice(-MAX_VERSIONS).reverse();
    const all = await Promise.all(
      recent.map(({ x, n }) =>
        api<{ objects: BtPrompt[] }>(`/v1/prompt?project_id=${pid}&slug=${slug(id)}&version=${x}`).then((r) =>
          r.objects[0] ? toVersion(id, n, r.objects[0]) : null,
        ),
      ),
    );
    return { versions: all.filter((v): v is PromptVersion => !!v), production: await production(id, h) };
  },

  async get(id, version) {
    const h = await history(id);
    const x = h?.xacts[version - 1];
    if (!x) return null;
    const p = await fetchPrompt(id, `&version=${x}`);
    return p ? toVersion(id, version, p) : null;
  },

  async getProduction(id) {
    const h = await history(id);
    if (!h) return null;
    const n = await production(id, h);
    return n ? this.get(id, n) : null;
  },

  async create(id, template, note) {
    const p = await api<BtPrompt>("/v1/prompt", {
      method: "PUT",
      body: JSON.stringify({
        project_id: await project(),
        name: `AI Lab · ${id}`,
        slug: slug(id),
        description: note,
        tags: ["ai-lab"],
        // "none": o Braintrust não interpreta {{var}}; quem preenche é o app.
        prompt_data: { prompt: { type: "completion", content: template }, template_format: "none" },
      }),
    });
    const h = await history(id);
    const n = h ? h.xacts.indexOf(String(p._xact_id)) + 1 || h.xacts.length : 1;
    return { prompt_id: id, version: n, template, note, created_at: Date.now() };
  },

  async publish(id, version) {
    if (hasEnvironments()) {
      const h = await history(id);
      const x = h?.xacts[version - 1];
      if (!h || !x) throw new Error(`Versão ${version} não existe no Braintrust`);
      await api(`/environment-object/prompt/${h.promptId}/production`, { method: "PUT", body: JSON.stringify({ object_version: x }) });
      return;
    }
    await obsDb().insert({
      table: "prompt_labels",
      format: "JSONEachRow",
      values: [{ prompt_id: localKey(id), label: "production", version, updated_at: new Date().toISOString() }],
    });
  },

  consoleLink: () => "https://www.braintrust.dev/app",
};
