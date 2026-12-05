import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { compatibleEndpoint, splitBenchModel } from "@/core/bench/providers";

// Config (não conta como lógica): OpenRouter pelo provider dele; OpenCode Go pelo provider
// OpenAI-compatible, com os headers que o Go pede (o modelo simulado do nível 10 vai pelo mesmo caminho).
// Um modelo novo por caso = uma sessão por conversa.
const openrouter = createOpenRouter({ apiKey: process.env.OPENROUTER_API_KEY, appName: "AI Lab · bancada" });

export function benchModel(id: string) {
  const { provider, model } = splitBenchModel(id);
  if (provider === "openrouter") return openrouter(model);
  const { baseURL, apiKey, headers } = compatibleEndpoint(provider);
  return createOpenAICompatible({ name: provider, baseURL, apiKey, headers, includeUsage: true, supportsStructuredOutputs: true })(model);
}
