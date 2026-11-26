import "server-only";
import { ping, systemOne, type SystemOneTarget } from "@/core/decisions/systemone";
import type { DecisionEngineId } from "@/core/decisions/catalog";
import type { DecisionRun, EngineStatus, QuestionSet } from "@/core/decisions/types";
import { resolveModel } from "@/core/models";
import { decideWithLlm } from "./ai-sdk/decide";

/*
 * Motores de decisão: Laya e Kev (locais), Jev (nuvem, precisa de chave) e o LLM de referência.
 * Os três primeiros falam o protocolo System One; muda só o alvo.
 */

function target(id: Exclude<DecisionEngineId, "llm">): SystemOneTarget {
  const env = process.env;
  if (id === "laya") return { engine: id, baseUrl: env.LAYA_URL ?? "http://127.0.0.1:8010", model: env.LAYA_MODEL ?? "multilingual" };
  if (id === "kev") return { engine: id, baseUrl: env.KEV_URL ?? "http://127.0.0.1:8009", model: env.KEV_MODEL ?? "kev-latest" };
  // Jev: TypeSafe (padrão), OpenRouter ou OpenCode, que tem o `jev-1.13-free`.
  return {
    engine: id,
    baseUrl: env.JEV_BASE_URL ?? "https://api.typesafe.ai",
    model: env.JEV_MODEL ?? "jev-latest",
    apiKey: env.JEV_API_KEY,
  };
}

export async function decide(
  engine: DecisionEngineId,
  state: string,
  questions: QuestionSet,
  opts: { model?: string; signal?: AbortSignal } = {},
): Promise<DecisionRun> {
  if (engine === "llm") return decideWithLlm(resolveModel(opts.model), state, questions, opts.signal);
  if (engine === "jev" && !process.env.JEV_API_KEY) {
    return { engine, model: target("jev").model, ok: false, ms: 0, answers: {}, error: "Sem JEV_API_KEY no .env.local" };
  }
  return systemOne(target(engine), state, questions, opts.signal);
}

export async function engineStatus(model?: string): Promise<EngineStatus[]> {
  const laya = target("laya");
  const kev = target("kev");
  const jev = target("jev");
  const [layaHealth, kevModels] = await Promise.all([ping(`${laya.baseUrl}/health`), ping(`${kev.baseUrl}/v1/models`)]);
  const kevInfo = (kevModels?.models as { run?: string; backend?: string; device?: string }[] | undefined)?.[0];
  return [
    {
      id: "laya",
      online: !!layaHealth,
      model: laya.model,
      detail: layaHealth
        ? `${laya.baseUrl} · ${(layaHealth.device as string) ?? ""} · ${((layaHealth.loaded as string[]) ?? []).join(", ")}`
        : `fora do ar em ${laya.baseUrl}: npm run laya`,
    },
    {
      id: "kev",
      online: !!kevModels,
      model: kevInfo?.run ?? kev.model,
      detail: kevModels ? `${kev.baseUrl} · ${kevInfo?.backend ?? ""} ${kevInfo?.device ?? ""}` : `fora do ar em ${kev.baseUrl}: npm run kev`,
    },
    {
      id: "jev",
      online: !!process.env.JEV_API_KEY,
      model: jev.model,
      detail: process.env.JEV_API_KEY ? new URL(jev.baseUrl).host : "implementado, sem chave (JEV_API_KEY)",
    },
    {
      id: "llm",
      online: !!process.env.OPENROUTER_API_KEY,
      model: resolveModel(model),
      detail: "OpenRouter · saída estruturada do AI SDK",
    },
  ];
}
