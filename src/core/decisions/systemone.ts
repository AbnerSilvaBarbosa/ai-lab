import "server-only";
import { toAnswers, wireQuestions, type RawAnswer } from "./normalize";
import type { DecisionRun, QuestionSet } from "./types";

/*
 * Cliente do protocolo System One (`POST /v1/systemone`), o mesmo do Jev da TypeSafe.
 * Laya e Kev falam o mesmo protocolo rodando na sua máquina, então um cliente serve para os três:
 * só mudam a URL, o modelo e a chave.
 *
 * Usamos o protocolo direto (e não o `experimental_decide` do AI SDK) para não perder os campos
 * extras que cada motor devolve, como `latency_ms` do Kev e `routing` da Laya.
 */

export type SystemOneTarget = { engine: string; baseUrl: string; model: string; apiKey?: string };

export async function systemOne(
  target: SystemOneTarget,
  state: string,
  questions: QuestionSet,
  signal?: AbortSignal,
): Promise<DecisionRun> {
  const started = performance.now();
  const base: DecisionRun = { engine: target.engine, model: target.model, ok: false, ms: 0, answers: {} };
  try {
    const res = await fetch(`${target.baseUrl.replace(/\/+$/, "")}/v1/systemone`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(target.apiKey && { authorization: `Bearer ${target.apiKey}` }),
      },
      body: JSON.stringify({ model: target.model, state, questions: wireQuestions(questions) }),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120_000)]) : AbortSignal.timeout(120_000),
    });
    const ms = Math.round(performance.now() - started);
    const text = await res.text();
    if (!res.ok) return { ...base, ms, error: `${res.status}: ${text.slice(0, 300)}` };
    const json = JSON.parse(text) as {
      model?: string;
      answers?: Record<string, RawAnswer>;
      usage?: { input_tokens?: number; output_tokens?: number };
      latency_ms?: number;
    };
    return {
      ...base,
      ok: true,
      ms,
      model: json.model ?? target.model,
      ...(typeof json.latency_ms === "number" && { modelMs: Math.round(json.latency_ms) }),
      usage: { input: json.usage?.input_tokens ?? 0, output: json.usage?.output_tokens ?? 0 },
      answers: toAnswers(questions, json.answers ?? {}),
    };
  } catch (e) {
    const msg = e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message) : String(e);
    return { ...base, ms: Math.round(performance.now() - started), error: msg };
  }
}

/** Ping rápido: o servidor está de pé? */
export async function ping(url: string, headers?: Record<string, string>) {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(1500), cache: "no-store" });
    return res.ok ? ((await res.json().catch(() => ({}))) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
