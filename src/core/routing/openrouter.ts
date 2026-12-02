import "server-only";
import type { CreditInfo, ProviderEndpoint, RouteRun } from "./types";

/*
 * Cliente HTTP do OpenRouter para a tela /roteamento.
 *
 * Aqui não usamos o AI SDK de propósito: a tela existe para mostrar o JSON de roteamento
 * (`provider`, `models`, `plugins`) e o que volta em cada pedaço do stream (`provider`, `model`, `usage.cost`).
 * Com o fetch direto dá para medir o tempo até o primeiro token sem nenhuma camada no meio.
 */

const BASE = "https://openrouter.ai/api/v1";

function headers(extra?: Record<string, string>): Record<string, string> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY não configurada");
  return {
    authorization: `Bearer ${key}`,
    "content-type": "application/json",
    "HTTP-Referer": "http://localhost:3000",
    "X-Title": "AI Lab",
    ...extra,
  };
}

type Percentiles = { p50?: number; p75?: number; p90?: number; p99?: number } | null;

/** Provedores que servem um modelo, com preço e o desempenho medido pelo OpenRouter nos últimos 30 min. */
export async function listEndpoints(model: string): Promise<{ model: string; name: string; endpoints: ProviderEndpoint[] }> {
  // O endpoint é por modelo-base: a variante `:free` aparece como um endpoint de preço zero na lista.
  const base = model.replace(/:[a-z]+$/, "");
  const res = await fetch(`${BASE}/models/${base}/endpoints`, { headers: headers(), signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as {
    data: {
      id: string;
      name: string;
      endpoints: Array<{
        provider_name: string;
        tag: string;
        quantization?: string | null;
        context_length?: number;
        max_completion_tokens?: number | null;
        status?: number;
        pricing: { prompt: string; completion: string };
        uptime_last_30m?: number | null;
        latency_last_30m?: Percentiles;
        throughput_last_30m?: Percentiles;
        supported_parameters?: string[];
      }>;
    };
  };
  return {
    model: base,
    name: json.data.name,
    endpoints: json.data.endpoints.map((e) => ({
      provider: e.provider_name,
      tag: e.tag,
      quantization: e.quantization ?? null,
      contextLength: e.context_length ?? null,
      // US$ por token -> US$ por milhão de tokens (o jeito que todo mundo compara)
      inPerM: Number(e.pricing.prompt) * 1e6,
      outPerM: Number(e.pricing.completion) * 1e6,
      latencyP50: e.latency_last_30m?.p50 ?? null,
      latencyP90: e.latency_last_30m?.p90 ?? null,
      throughputP50: e.throughput_last_30m?.p50 ?? null,
      uptime: e.uptime_last_30m ?? null,
      tools: e.supported_parameters?.includes("tools") ?? false,
    })),
  };
}

/** Saldo da conta. Chaves de conta comum leem /credits; se falhar, cai para /key. */
export async function credits(): Promise<CreditInfo | null> {
  try {
    const res = await fetch(`${BASE}/credits`, { headers: headers(), signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) return null;
    const { data } = (await res.json()) as { data: { total_credits: number; total_usage: number } };
    return { total: data.total_credits, used: data.total_usage, remaining: data.total_credits - data.total_usage };
  } catch {
    return null;
  }
}

/**
 * Faz um pedido de chat em streaming com o corpo que a estratégia montou e mede:
 * tempo até o primeiro token de texto, tempo total, tokens/s, quem atendeu e quanto custou.
 */
export async function runRoute(body: Record<string, unknown>, signal?: AbortSignal): Promise<RouteRun> {
  const started = performance.now();
  // O custo (`usage.cost`) já vem sempre no último pedaço; `usage.include` foi aposentado.
  const request = { ...body, stream: true };
  const run: RouteRun = { ok: false, ms: 0, request, text: "" };
  try {
    const res = await fetch(`${BASE}/chat/completions`, {
      method: "POST",
      // Pede ao OpenRouter o "porquê": estratégia, provedores candidatos e qual foi escolhido.
      headers: headers({ "X-OpenRouter-Metadata": "enabled" }),
      body: JSON.stringify(request),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(90_000)]) : AbortSignal.timeout(90_000),
    });
    if (!res.ok || !res.body) {
      return { ...run, ms: Math.round(performance.now() - started), error: `${res.status}: ${(await res.text()).slice(0, 400)}` };
    }

    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let firstToken: number | undefined;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        // Linhas que começam com ":" são comentários de keep-alive (": OPENROUTER PROCESSING").
        if (!line.startsWith("data: ")) continue;
        const data = line.slice(6).trim();
        if (data === "[DONE]") continue;
        const chunk = JSON.parse(data) as {
          id?: string;
          model?: string;
          provider?: string;
          error?: { message?: string; code?: number };
          choices?: Array<{ delta?: { content?: string | null; reasoning?: string | null }; finish_reason?: string | null }>;
          openrouter_metadata?: {
            strategy?: string;
            summary?: string;
            region?: string;
            attempt?: number;
            endpoints?: { total?: number; available?: Array<{ provider: string; model: string; selected?: boolean }> };
          };
          usage?: {
            prompt_tokens?: number;
            completion_tokens?: number;
            cost?: number;
            completion_tokens_details?: { reasoning_tokens?: number };
          };
        };
        if (chunk.error) {
          // Erro no meio do stream (o provedor caiu depois de começar): o OpenRouter manda como chunk.
          run.error = `${chunk.error.code ?? ""} ${chunk.error.message ?? "erro no stream"}`.trim();
          continue;
        }
        run.generationId ??= chunk.id;
        if (chunk.model) run.model = chunk.model;
        if (chunk.provider) run.provider = chunk.provider;
        const delta = chunk.choices?.[0]?.delta;
        if ((delta?.content || delta?.reasoning) && firstToken === undefined) firstToken = performance.now();
        if (delta?.content) run.text += delta.content;
        const finish = chunk.choices?.[0]?.finish_reason;
        if (finish) run.finishReason = finish;
        const meta = chunk.openrouter_metadata;
        if (meta) {
          const available = meta.endpoints?.available ?? [];
          run.routing = {
            strategy: meta.strategy,
            summary: meta.summary,
            region: meta.region,
            attempt: meta.attempt,
            total: meta.endpoints?.total,
            available: available.length,
            // Data da versão no fim do id ("google/gemma-4-31b-it-20260402") só polui a tela.
            candidates: available.slice(0, 8).map((c) => ({ ...c, model: c.model.replace(/-\d{8}$/, "") })),
          };
        }
        if (chunk.usage) {
          run.usage = {
            input: chunk.usage.prompt_tokens ?? 0,
            output: chunk.usage.completion_tokens ?? 0,
            reasoning: chunk.usage.completion_tokens_details?.reasoning_tokens ?? 0,
          };
          run.cost = chunk.usage.cost ?? 0;
        }
      }
    }
    const end = performance.now();
    run.ms = Math.round(end - started);
    if (firstToken !== undefined) {
      run.ttftMs = Math.round(firstToken - started);
      const genSeconds = (end - firstToken) / 1000;
      if (run.usage?.output && genSeconds > 0.05) run.tokensPerSec = Math.round(run.usage.output / genSeconds);
    }
    run.ok = !run.error;
    return run;
  } catch (e) {
    const msg = e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message) : String(e);
    return { ...run, ms: Math.round(performance.now() - started), error: msg };
  }
}
