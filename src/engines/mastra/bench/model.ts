import "server-only";
import { RequestContext } from "@mastra/core/request-context";
import { compatibleEndpoint, splitBenchModel } from "@/core/bench/providers";

// Config (não conta como lógica): o modelo vem do pedido. O roteador de modelos do Mastra
// entende "openrouter/<id>" e lê OPENROUTER_API_KEY do ambiente. Para o OpenCode Go, o Mastra
// aceita um objeto { id, url, apiKey, headers } de qualquer API compatível com a OpenAI (o simulado do nível 10 também).
// Os headers (com a sessão) nascem uma vez por caso, no contexto: todos os passos do agente usam a mesma sessão.
export type BenchContext = { model: string; headers: Record<string, string> };

export const modelFromContext = ({ requestContext }: { requestContext: RequestContext<BenchContext> }) => {
  const { provider, model } = splitBenchModel(requestContext.get("model"));
  if (provider === "openrouter") return `openrouter/${model}` as const;
  const { baseURL, apiKey } = compatibleEndpoint(provider);
  return { id: `${provider}/${model}` as const, url: baseURL, apiKey, headers: requestContext.get("headers") };
};

export const contextFor = (model: string) =>
  new RequestContext<BenchContext>([
    ["model", model],
    ["headers", ((p) => (p === "openrouter" ? {} : compatibleEndpoint(p).headers))(splitBenchModel(model).provider)],
  ]);
