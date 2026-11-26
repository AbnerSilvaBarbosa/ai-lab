import "server-only";
import type { Telemetry } from "ai";
import { saveRun } from "@/core/observability/store";
import type { RunRecord, RunStatus, StepRecord, ToolRecord, TraceMeta } from "@/core/observability/types";

/*
 * Integração de telemetria do AI SDK 7 (interface `Telemetry`, docs: ai-sdk-core/telemetry).
 * O SDK chama estes ganchos durante o streamText; juntamos tudo em memória e,
 * quando a chamada termina (ok, erro ou cancelada), gravamos run + passos + ferramentas
 * no ClickHouse. Uma instância por chamada: o `meta` (conversa, turno...) vem da rota.
 */

const MAX_TEXT = 4000;
const cut = (s: string, n = MAX_TEXT) => (s.length > n ? `${s.slice(0, n)}…` : s);
const json = (v: unknown) => {
  try {
    return cut(typeof v === "string" ? v : JSON.stringify(v));
  } catch {
    return String(v);
  }
};
const n = (v: number | undefined) => Math.max(0, Math.round(v ?? 0));
const errText = (e: unknown) => (e instanceof Error ? e.message : json(e));

type Usage = {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  inputTokenDetails?: { cacheReadTokens?: number };
  outputTokenDetails?: { reasoningTokens?: number };
};

/** O OpenRouter manda o custo real em providerMetadata.openrouter.usage.cost (com `usage: { include: true }`). */
function costOf(meta: unknown): number {
  const c = (meta as { openrouter?: { usage?: { cost?: unknown } } } | undefined)?.openrouter?.usage?.cost;
  return typeof c === "number" && Number.isFinite(c) ? c : 0;
}

export function clickhouseTelemetry(meta: TraceMeta): Telemetry {
  let callId = "";
  let provider = "";
  let model = "";
  let startedAt = Date.now();
  let saved = false;

  const stepStarts = new Map<number, number>();
  const toolStarts = new Map<string, number>();
  const steps: StepRecord[] = [];
  const tools: ToolRecord[] = [];
  /** Ferramentas chamadas pelo modelo em cada passo (inclui as do navegador, que não executam aqui). */
  const calledTools: { step: number; id: string; name: string; input: unknown; at: number }[] = [];

  async function finish(status: RunStatus, extra: { error?: unknown; finishReason?: string; usage?: Usage } = {}) {
    if (saved || !callId) return;
    saved = true;
    const endedAt = Date.now();

    // Chamadas sem execução no servidor = ferramentas do navegador (o front executa e reenvia).
    const executed = new Set(tools.map((t) => t.tool_call_id));
    for (const c of calledTools) {
      if (executed.has(c.id)) continue;
      tools.push({
        call_id: callId,
        step: c.step,
        tool_call_id: c.id,
        tool_name: c.name,
        started_at: c.at,
        duration_ms: null,
        status: "client",
        input: json(c.input),
        output: "",
        error: "",
      });
    }

    // Soma dos passos (no abort/erro não há `usage` agregado).
    const sum = (k: keyof StepRecord) => steps.reduce((a, s) => a + (Number(s[k]) || 0), 0);
    const u = extra.usage;
    const last = steps.at(-1);

    const run: RunRecord = {
      call_id: callId,
      chat_id: meta.chatId,
      turn: meta.turn,
      kind: meta.kind,
      engine: meta.engine,
      scenario: meta.scenario,
      prompt_version: meta.promptVersion,
      prompt_store: meta.promptStore,
      source: meta.source,
      provider,
      model,
      started_at: startedAt,
      ended_at: endedAt,
      duration_ms: endedAt - startedAt,
      ttft_ms: steps[0]?.ttft_ms ?? null,
      status,
      error: extra.error ? cut(errText(extra.error), 1000) : "",
      finish_reason: extra.finishReason ?? last?.finish_reason ?? "",
      steps: steps.length,
      input_tokens: u ? n(u.inputTokens) : sum("input_tokens"),
      output_tokens: u ? n(u.outputTokens) : sum("output_tokens"),
      reasoning_tokens: u ? n(u.outputTokenDetails?.reasoningTokens) : sum("reasoning_tokens"),
      cached_tokens: u ? n(u.inputTokenDetails?.cacheReadTokens) : sum("cached_tokens"),
      total_tokens: u ? n(u.totalTokens) : sum("input_tokens") + sum("output_tokens"),
      cost_usd: sum("cost_usd"),
      tools: tools.map((t) => t.tool_name),
      prompt: cut(meta.prompt, 1000),
      output: cut(steps.map((s) => s.text).filter(Boolean).join("\n\n")),
    };
    await saveRun(run, steps, tools);
  }

  return {
    onStart(e) {
      callId = e.callId;
      if ("provider" in e && "modelId" in e) {
        provider = String(e.provider);
        model = String(e.modelId);
      }
      startedAt = e.timestamp ?? Date.now();
    },

    onStepStart(e) {
      stepStarts.set(e.stepNumber, e.timestamp ?? Date.now());
    },

    onToolExecutionStart(e) {
      toolStarts.set(e.toolCall.toolCallId, e.timestamp ?? Date.now());
    },

    onToolExecutionEnd(e) {
      const out = e.toolOutput;
      const end = e.timestamp ?? Date.now();
      const step = calledTools.find((c) => c.id === e.toolCall.toolCallId)?.step ?? steps.length;
      tools.push({
        call_id: e.callId,
        step,
        tool_call_id: e.toolCall.toolCallId,
        tool_name: e.toolCall.toolName,
        started_at: toolStarts.get(e.toolCall.toolCallId) ?? end - e.toolExecutionMs,
        duration_ms: Math.round(e.toolExecutionMs),
        status: out.type === "tool-error" ? "error" : "ok",
        input: json(e.toolCall.input),
        output: out.type === "tool-result" ? json(out.output) : "",
        error: out.type === "tool-error" ? cut(errText(out.error), 1000) : "",
      });
    },

    // Alguns provedores avisam as chamadas de ferramenta só no fim do passo; o
    // onLanguageModelCallEnd chega ANTES de as ferramentas do servidor rodarem.
    onLanguageModelCallEnd(e) {
      const at = e.timestamp ?? Date.now();
      const step = stepStarts.size ? Math.max(...stepStarts.keys()) : 0;
      for (const part of e.content ?? []) {
        if (part.type !== "tool-call" || calledTools.some((c) => c.id === part.toolCallId)) continue;
        calledTools.push({ step, id: part.toolCallId, name: part.toolName, input: part.input, at });
      }
    },

    onStepEnd(e) {
      const perf = e.performance;
      const u = e.usage;
      steps.push({
        call_id: e.callId,
        step: e.stepNumber,
        // No roteador automático (openrouter/free) a resposta diz qual modelo atendeu de fato.
        model: e.response?.modelId || e.model.modelId,
        started_at: stepStarts.get(e.stepNumber) ?? Date.now() - (perf?.stepTimeMs ?? 0),
        duration_ms: n(perf?.stepTimeMs),
        response_ms: n(perf?.responseTimeMs),
        ttft_ms: perf?.timeToFirstOutputMs != null ? n(perf.timeToFirstOutputMs) : null,
        output_tps: perf?.outputTokensPerSecond != null ? Math.round(perf.outputTokensPerSecond * 10) / 10 : null,
        input_tokens: n(u.inputTokens),
        output_tokens: n(u.outputTokens),
        reasoning_tokens: n(u.outputTokenDetails?.reasoningTokens),
        cached_tokens: n(u.inputTokenDetails?.cacheReadTokens),
        cost_usd: costOf(e.providerMetadata),
        finish_reason: e.finishReason,
        tool_calls: e.toolCalls.map((c) => c.toolName),
        text: cut(e.text),
      });
      for (const c of e.toolCalls) {
        if (calledTools.some((x) => x.id === c.toolCallId)) continue;
        calledTools.push({ step: e.stepNumber, id: c.toolCallId, name: c.toolName, input: c.input, at: Date.now() });
      }
    },

    async onEnd(e) {
      const ev = e as { finishReason?: string; usage?: Usage };
      await finish("ok", { finishReason: ev.finishReason, usage: ev.usage });
    },

    async onAbort() {
      await finish("aborted");
    },

    async onError(e) {
      await finish("error", { error: (e as { error?: unknown }).error ?? e });
    },
  };
}
