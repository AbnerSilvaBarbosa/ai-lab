/*
 * De onde vem cada modelo da bancada: OpenRouter (créditos) ou OpenCode Go (assinatura mensal).
 * Neutro: só ids, URLs e headers. Cada framework monta o cliente do jeito dele em src/engines/<id>/bench/model.ts.
 *
 * OpenCode Go: API compatível com a da OpenAI em https://opencode.ai/inference/go/openai/v1.
 * O Go foi feito para coding agents e monitora o tráfego. Para pedidos de chat ele exige:
 *   1. um User-Agent próprio (não o nome genérico de um SDK);
 *   2. um id de sessão estável por conversa no header x-opencode-session.
 * https://opencode.ai/docs/console/go/#where-can-i-use-it
 */

export type BenchProvider = "openrouter" | "opencode-go" | "mock";

const GO_PREFIX = "opencode-go/";

const MOCK_PREFIX = "mock/";

/** "opencode-go/deepseek-v4.1-flash" → Go; "mock/f10" → modelo simulado local; qualquer outro id → OpenRouter. */
export function splitBenchModel(id: string): { provider: BenchProvider; model: string } {
  if (id.startsWith(GO_PREFIX)) return { provider: "opencode-go", model: id.slice(GO_PREFIX.length) };
  if (id.startsWith(MOCK_PREFIX)) return { provider: "mock", model: id.slice(MOCK_PREFIX.length) };
  return { provider: "openrouter", model: id };
}

export const OPENCODE_GO = {
  baseURL: "https://opencode.ai/inference/go/openai/v1",
  modelsURL: "https://opencode.ai/inference/go/v1/models",
  usageURL: "https://opencode.ai/inference/go/v1/usage",
  userAgent: "ai-lab-bench/1.0",
};

/**
 * Embeddings do nível 5, iguais nos três: text-embedding-3-small pelo OpenCode Go (API de embeddings da OpenAI).
 * O Go libera embeddings para qualquer cliente, sem x-opencode-session. 1536 dimensões.
 */
export const BENCH_EMBEDDING = {
  baseURL: OPENCODE_GO.baseURL,
  model: "text-embedding-3-small",
  dimensions: 1536,
  apiKeyEnv: "OPENCODE_API_KEY",
} as const;

/** Headers de uma conversa no Go. Chame uma vez por caso, para que todos os passos do agente usem a mesma sessão. */
export function goHeaders(): Record<string, string> {
  return { "User-Agent": OPENCODE_GO.userAgent, "x-opencode-session": `ai-lab-bench-${crypto.randomUUID()}` };
}

/**
 * Modelo simulado do nível 10 (/api/bench/mock/v1): fala a API da OpenAI, segue o roteiro do MRR com latência
 * realista e devolve 500/429 numa fração dos pedidos ("mock/f10" = 10%). Mede o framework, não o modelo, e não custa nada.
 */
export const MOCK_LLM = {
  baseURL: `http://localhost:${process.env.PORT ?? 3000}/api/bench/mock/v1`,
  apiKey: "mock",
};

/** Endpoint compatível com a OpenAI (Go ou simulado): base, chave e headers de UMA conversa. */
export function compatibleEndpoint(provider: Exclude<BenchProvider, "openrouter">) {
  return provider === "opencode-go"
    ? { baseURL: OPENCODE_GO.baseURL, apiKey: process.env.OPENCODE_API_KEY, headers: goHeaders() }
    : { baseURL: MOCK_LLM.baseURL, apiKey: MOCK_LLM.apiKey, headers: {} as Record<string, string> };
}
