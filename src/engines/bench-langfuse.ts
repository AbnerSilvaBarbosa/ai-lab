import "server-only";
import { LangfuseSpanProcessor } from "@langfuse/otel";
import { setLangfuseTracerProvider } from "@langfuse/tracing";
import { BasicTracerProvider } from "@opentelemetry/sdk-trace-base";

/*
 * Langfuse do nível 10 (roda local: langfuse/docker-compose.yml). AI SDK e LangChain mandam traces por
 * OpenTelemetry para o mesmo provider (o AI SDK pelo @ai-sdk/otel, o LangChain pelo CallbackHandler do
 * @langfuse/langchain, que usa o provider registrado aqui). O Mastra tem o exporter próprio (@mastra/langfuse).
 * Provider local (não global): o Next.js não começa a mandar os spans dele para o Langfuse.
 */

const g = globalThis as unknown as { __benchLangfuse?: { provider: BasicTracerProvider | null } };

export const langfuseConfig = () =>
  process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY && process.env.LANGFUSE_BASE_URL
    ? { publicKey: process.env.LANGFUSE_PUBLIC_KEY, secretKey: process.env.LANGFUSE_SECRET_KEY, baseUrl: process.env.LANGFUSE_BASE_URL }
    : null;

/** Provider OpenTelemetry que exporta para o Langfuse, ou null sem as chaves no .env.local. */
export function langfuseProvider(): BasicTracerProvider | null {
  if (g.__benchLangfuse) return g.__benchLangfuse.provider;
  const cfg = langfuseConfig();
  const provider = cfg ? new BasicTracerProvider({ spanProcessors: [new LangfuseSpanProcessor({ ...cfg, environment: "bench" })] }) : null;
  if (provider) setLangfuseTracerProvider(provider);
  return (g.__benchLangfuse = { provider }).provider;
}

/** Manda o que estiver no buffer (no fim de um teste de stress). */
export async function flushLangfuse() {
  await g.__benchLangfuse?.provider?.forceFlush().catch(() => {});
}
