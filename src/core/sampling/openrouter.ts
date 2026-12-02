import "server-only";
import { SAMPLING_MODEL, type GenParams } from "./catalog";
import type { TokenLogprob } from "./math";

/*
 * Chamadas da tela /parametros, direto na API do OpenRouter (sem AI SDK: a tela mostra o JSON que vai).
 * `provider.require_parameters: true` faz o OpenRouter só usar provedores que aceitam TODOS os
 * parâmetros do pedido. Sem isso, um parâmetro que o provedor não conhece é ignorado em silêncio.
 */

const URL = "https://openrouter.ai/api/v1/chat/completions";

async function post(body: Record<string, unknown>, signal?: AbortSignal) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY não configurada");
  const res = await fetch(URL, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "HTTP-Referer": "http://localhost:3000", "X-Title": "AI Lab" },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {}
  const err = json.error as { message?: string; code?: number } | undefined;
  if (!res.ok || err) throw new Error(`${err?.code ?? res.status}: ${err?.message ?? text.slice(0, 200)}`);
  return json as {
    provider?: string;
    model?: string;
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
    choices: Array<{
      finish_reason?: string;
      message: { content?: string | null };
      logprobs?: { content?: Array<{ token: string; logprob: number; top_logprobs?: TokenLogprob[] }> } | null;
    }>;
  };
}

export type Distribution = {
  prompt: string;
  /** Os 20 candidatos mais prováveis para o 1º token da resposta */
  candidates: TokenLogprob[];
  /** O token que o modelo sorteou de verdade (temperatura 1), com a probabilidade dele */
  sampled: TokenLogprob | null;
  provider?: string;
  cost: number;
  request: Record<string, unknown>;
};

/** Uma chamada de 1 token com os 20 candidatos: é tudo o que o laboratório de token precisa. */
export async function nextTokenDistribution(prompt: string, signal?: AbortSignal): Promise<Distribution> {
  const request = {
    model: SAMPLING_MODEL,
    provider: { require_parameters: true },
    messages: [{ role: "user", content: prompt }],
    max_tokens: 1,
    temperature: 1,
    logprobs: true,
    top_logprobs: 20,
  };
  const json = await post(request, signal);
  const first = json.choices[0]?.logprobs?.content?.[0];
  if (!first?.top_logprobs?.length) throw new Error("O provedor não devolveu logprobs. Tente de novo.");
  return {
    prompt,
    candidates: first.top_logprobs.map((t) => ({ token: t.token, logprob: t.logprob })),
    sampled: { token: first.token, logprob: first.logprob },
    provider: json.provider,
    cost: json.usage?.cost ?? 0,
    request,
  };
}

export type Generation = {
  ok: boolean;
  text: string;
  finishReason?: string;
  ms: number;
  outputTokens?: number;
  cost: number;
  provider?: string;
  error?: string;
};

/** Gera uma resposta com os parâmetros pedidos (já validados). */
export async function generate(prompt: string, params: GenParams, signal?: AbortSignal): Promise<Generation> {
  const started = performance.now();
  try {
    const json = await post(
      { model: SAMPLING_MODEL, provider: { require_parameters: true }, messages: [{ role: "user", content: prompt }], ...params },
      signal,
    );
    const c = json.choices[0];
    return {
      ok: true,
      text: c?.message.content ?? "",
      finishReason: c?.finish_reason,
      ms: Math.round(performance.now() - started),
      outputTokens: json.usage?.completion_tokens,
      cost: json.usage?.cost ?? 0,
      provider: json.provider,
    };
  } catch (e) {
    return { ok: false, text: "", ms: Math.round(performance.now() - started), cost: 0, error: e instanceof Error ? e.message : String(e) };
  }
}

const clamp = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);

/** Valida o que veio da tela: só parâmetros conhecidos, dentro dos intervalos da API. */
export function cleanParams(raw: unknown): GenParams {
  const r = (raw ?? {}) as Record<string, unknown>;
  const p: GenParams = {
    temperature: clamp(r.temperature, 0, 2),
    top_p: clamp(r.top_p, 0, 1),
    top_k: clamp(r.top_k, 0, 200),
    min_p: clamp(r.min_p, 0, 1),
    frequency_penalty: clamp(r.frequency_penalty, -2, 2),
    presence_penalty: clamp(r.presence_penalty, -2, 2),
    repetition_penalty: clamp(r.repetition_penalty, 0, 2),
    // teto de 400: a tela é para comparar, não para textão (e protege o saldo)
    max_tokens: Math.round(clamp(r.max_tokens, 1, 400) ?? 150),
    seed: typeof r.seed === "number" && Number.isInteger(r.seed) ? r.seed : undefined,
    stop: Array.isArray(r.stop) ? r.stop.filter((s): s is string => typeof s === "string" && s.length > 0).slice(0, 4) : undefined,
  };
  if (p.top_k !== undefined) p.top_k = Math.round(p.top_k);
  // Campos vazios não vão: sem o campo, vale o padrão do provedor.
  return Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length))) as GenParams;
}
