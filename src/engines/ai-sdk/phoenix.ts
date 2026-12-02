import "server-only";
import { OpenTelemetry } from "@ai-sdk/otel";
import { ensureCollectorEndpoint, OTLPTraceExporter, register } from "@arizeai/phoenix-otel";
import { enrichSpanWithOpenInference, isOpenInferenceSpan, OpenInferenceBatchSpanProcessor } from "@arizeai/phoenix-otel/vercel";
import type { Telemetry } from "ai";

/*
 * Arize Phoenix (open source, roda local: phoenix/docker-compose.yml).
 * O AI SDK 7 gera spans OpenTelemetry pelo @ai-sdk/otel; o processador da OpenInference
 * traduz para o formato que o Phoenix entende (LLM, TOOL, AGENT...) e exporta por OTLP.
 *
 * Só liga com PHOENIX_COLLECTOR_ENDPOINT no .env.local. É um destino A MAIS: a nossa
 * telemetria do ClickHouse (/observabilidade) continua igual.
 *
 * Não registramos o provider como global (global: false): o tracer vai direto para o
 * @ai-sdk/otel, então o Next.js não começa a mandar os spans dele (rotas, fetch...) para cá.
 */

/** Chaves do runtimeContext que viram metadado no Phoenix (o resto fica de fora). */
export const PHOENIX_CONTEXT = { chatId: true, turn: true, scenario: true, promptVersion: true, source: true } as const;

type Cached = { integration: Telemetry | null };
const g = globalThis as typeof globalThis & { __phoenix?: Cached };

/** Integração de telemetria do Phoenix, ou null quando está desligado. Uma só por processo (sobrevive ao HMR). */
export function phoenixTelemetry(): Telemetry | null {
  if (g.__phoenix) return g.__phoenix.integration;
  const url = process.env.PHOENIX_COLLECTOR_ENDPOINT;
  if (!url) return (g.__phoenix = { integration: null }).integration;

  const provider = register({
    projectName: process.env.PHOENIX_PROJECT_NAME || "ai-lab",
    global: false,
    spanProcessors: [
      new OpenInferenceBatchSpanProcessor({
        exporter: new OTLPTraceExporter({
          url: ensureCollectorEndpoint(url),
          headers: process.env.PHOENIX_API_KEY ? { Authorization: `Bearer ${process.env.PHOENIX_API_KEY}` } : undefined,
        }),
        spanFilter: isOpenInferenceSpan,
      }),
    ],
  });

  const integration = new OpenTelemetry({
    tracer: provider.getTracer("ai-lab"),
    // Nome do span raiz = cenário (functionId), não o id do modelo.
    agentSpanName: "functionId",
    usage: true,
    providerMetadata: true,
    runtimeContext: true,
    // Cabeçalhos podem levar a chave do OpenRouter: nunca mandar.
    headers: false,
    toolChoice: true,
    enrichSpan: (opts) => {
      const attrs = enrichSpanWithOpenInference(opts) ?? {};
      // A conversa do chat vira uma "sessão" no Phoenix (aba Sessions agrupa os turnos).
      const chatId = opts.runtimeContext?.chatId;
      return typeof chatId === "string" && chatId ? { ...attrs, "session.id": chatId } : attrs;
    },
  });

  return (g.__phoenix = { integration }).integration;
}
