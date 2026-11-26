import "server-only";
import type { PromptVersion } from "../types";
import { externalName, type PromptStore } from "./types";

/*
 * PromptLayer (só nuvem; precisa de PROMPTLAYER_API_KEY). Prompt Registry via REST:
 *   POST  /rest/prompt-templates                    publica a próxima versão
 *   GET   /prompt-templates/{nome}?version=|label=  versão "crua" (sem preencher variáveis)
 *   GET   /prompt-templates/{nome}/labels           release labels (id, versão)
 *   PATCH /prompt-labels/{id}                       move um label para outra versão
 *   POST  /prompts/{templateId}/label               cria um label
 * Não existe "listar versões": buscamos uma a uma, da mais nova para trás.
 * O rótulo de produção no PromptLayer, por convenção da documentação, é "prod".
 * template_format "jinja2": eles reconhecem {{var}} como variável (quem preenche somos nós).
 */

const BASE = "https://api.promptlayer.com";
const LABEL = "prod";
const MAX_VERSIONS = 20;

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "X-API-KEY": process.env.PROMPTLAYER_API_KEY ?? "",
      "content-type": "application/json",
      "cache-control": "no-cache",
      ...init.headers,
    },
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw Object.assign(new Error(`PromptLayer ${res.status}: ${text.slice(0, 200)}`), { status: res.status });
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

type PlRaw = {
  id: number;
  version: number;
  commit_message?: string | null;
  created_at?: string | null;
  prompt_template: { type: string; content?: { type: string; text?: string }[]; messages?: { content?: { text?: string }[] }[] };
};

const textOf = (t: PlRaw["prompt_template"]) =>
  (t.content ?? t.messages?.flatMap((m) => m.content ?? []) ?? []).map((c) => c.text ?? "").join("\n");

const toVersion = (id: string, p: PlRaw): PromptVersion => ({
  prompt_id: id,
  version: p.version,
  template: textOf(p.prompt_template),
  note: p.commit_message ?? "",
  created_at: p.created_at ? Date.parse(p.created_at) : null,
});

const name = (id: string) => encodeURIComponent(externalName(id));
const missing = (e: unknown) => [400, 404].includes((e as { status?: number }).status ?? 0);

async function raw(id: string, q = "") {
  try {
    return await api<PlRaw>(`/prompt-templates/${name(id)}${q ? `?${q}` : ""}`);
  } catch (e) {
    if (missing(e)) return null;
    throw e;
  }
}

async function labels(id: string) {
  try {
    const r = await api<{ release_labels: { release_label: string; release_label_id: number; prompt_version_number: number }[] }>(
      `/prompt-templates/${name(id)}/labels`,
    );
    return r.release_labels;
  } catch (e) {
    if (missing(e)) return [];
    throw e;
  }
}

export const promptlayerStore: PromptStore = {
  id: "promptlayer",
  missingConfig: () => (process.env.PROMPTLAYER_API_KEY ? [] : ["PROMPTLAYER_API_KEY"]),

  async list(id) {
    const latest = await raw(id);
    if (!latest) return { versions: [], production: null };
    const numbers = Array.from({ length: Math.min(latest.version, MAX_VERSIONS) }, (_, i) => latest.version - i);
    const [all, ls] = await Promise.all([Promise.all(numbers.map((v) => (v === latest.version ? latest : raw(id, `version=${v}`)))), labels(id)]);
    return {
      versions: all.filter((p): p is PlRaw => !!p).map((p) => toVersion(id, p)),
      production: ls.find((l) => l.release_label === LABEL)?.prompt_version_number ?? null,
    };
  },

  async get(id, version) {
    const p = await raw(id, `version=${version}`);
    return p ? toVersion(id, p) : null;
  },

  async getProduction(id) {
    const p = await raw(id, `label=${LABEL}`);
    return p ? toVersion(id, p) : null;
  },

  async create(id, template, note) {
    const r = await api<{ version_number: number; created_at?: string }>("/rest/prompt-templates", {
      method: "POST",
      body: JSON.stringify({
        prompt_template: { prompt_name: externalName(id), tags: ["ai-lab"] },
        prompt_version: {
          prompt_template: { type: "completion", content: [{ type: "text", text: template }], input_variables: [], template_format: "jinja2" },
          commit_message: note.slice(0, 72), // limite do PromptLayer
        },
        // release_labels não pode ir vazio (a API recusa); o label "prod" é movido no publish.
      }),
    });
    return { prompt_id: id, version: r.version_number, template, note: note.slice(0, 72), created_at: Date.now() };
  },

  async publish(id, version) {
    const current = (await labels(id)).find((l) => l.release_label === LABEL);
    if (current) {
      await api(`/prompt-labels/${current.release_label_id}`, { method: "PATCH", body: JSON.stringify({ prompt_version_number: version }) });
      return;
    }
    const t = await raw(id);
    if (!t) throw new Error("Template não encontrado no PromptLayer");
    await api(`/prompts/${t.id}/label`, { method: "POST", body: JSON.stringify({ prompt_version_number: version, name: LABEL }) });
  },

  consoleLink: () => "https://dashboard.promptlayer.com/registry",
};
