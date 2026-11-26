import "server-only";
import type { PromptVersion } from "../types";
import { externalName, type PromptStore } from "./types";

/*
 * Langfuse (open source; aqui roda local via langfuse/docker-compose.yml).
 * API pública v2 de prompts, autenticação Basic (public key : secret key):
 *   POST  /api/public/v2/prompts                          cria a próxima versão
 *   GET   /api/public/v2/prompts/{nome}?version=|label=   busca uma versão
 *   GET   /api/public/v2/prompts?name={nome}              lista as versões (números) e rótulos
 *   PATCH /api/public/v2/prompts/{nome}/versions/{v}      { newLabels } move o rótulo
 * O Langfuse usa {{variavel}} como nós; quem preenche é o app (render), não ele.
 */

const ENV = ["LANGFUSE_BASE_URL", "LANGFUSE_PUBLIC_KEY", "LANGFUSE_SECRET_KEY"] as const;
const base = () => process.env.LANGFUSE_BASE_URL!.replace(/\/$/, "");

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const auth = Buffer.from(`${process.env.LANGFUSE_PUBLIC_KEY}:${process.env.LANGFUSE_SECRET_KEY}`).toString("base64");
  const res = await fetch(`${base()}${path}`, {
    ...init,
    headers: { authorization: `Basic ${auth}`, "content-type": "application/json", ...init.headers },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw Object.assign(new Error(`Langfuse ${res.status}: ${text.slice(0, 200)}`), { status: res.status });
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

type LfPrompt = {
  name: string;
  version: number;
  prompt: string;
  labels: string[];
  commitMessage?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

const toVersion = (id: string, p: LfPrompt): PromptVersion => ({
  prompt_id: id,
  version: p.version,
  template: typeof p.prompt === "string" ? p.prompt : JSON.stringify(p.prompt),
  note: p.commitMessage ?? "",
  created_at: p.createdAt ? Date.parse(p.createdAt) : null,
});

const is404 = (e: unknown) => (e as { status?: number }).status === 404;

async function fetchOne(id: string, q: string) {
  try {
    return await api<LfPrompt>(`/api/public/v2/prompts/${encodeURIComponent(externalName(id))}?${q}`);
  } catch (e) {
    if (is404(e)) return null;
    throw e;
  }
}

export const langfuseStore: PromptStore = {
  id: "langfuse",
  missingConfig: () => ENV.filter((k) => !process.env[k]),

  async list(id) {
    const meta = await api<{ data: { versions: number[] }[] }>(
      `/api/public/v2/prompts?name=${encodeURIComponent(externalName(id))}&limit=1`,
    );
    const numbers = [...(meta.data[0]?.versions ?? [])].sort((a, b) => b - a).slice(0, 30);
    const all = await Promise.all(numbers.map((v) => fetchOne(id, `version=${v}`)));
    const versions = all.filter((p): p is LfPrompt => !!p);
    const prod = versions.find((p) => p.labels.includes("production"));
    return { versions: versions.map((p) => toVersion(id, p)), production: prod?.version ?? null };
  },

  async get(id, version) {
    const p = await fetchOne(id, `version=${version}`);
    return p ? toVersion(id, p) : null;
  },

  async getProduction(id) {
    const p = await fetchOne(id, "label=production");
    return p ? toVersion(id, p) : null;
  },

  async create(id, template, note) {
    const p = await api<LfPrompt>("/api/public/v2/prompts", {
      method: "POST",
      body: JSON.stringify({ name: externalName(id), type: "text", prompt: template, commitMessage: note, labels: [] }),
    });
    return toVersion(id, p);
  },

  async publish(id, version) {
    await api(`/api/public/v2/prompts/${encodeURIComponent(externalName(id))}/versions/${version}`, {
      method: "PATCH",
      body: JSON.stringify({ newLabels: ["production"] }),
    });
  },

  consoleLink: (id) =>
    process.env.LANGFUSE_BASE_URL
      ? `${base()}/project/${process.env.LANGFUSE_PROJECT_ID ?? "ai-lab"}/prompts/${encodeURIComponent(externalName(id))}`
      : undefined,
};
