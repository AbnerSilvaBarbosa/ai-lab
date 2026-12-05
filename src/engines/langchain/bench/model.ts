import "server-only";
import { ChatOpenAI } from "@langchain/openai";
import { ChatOpenRouter } from "@langchain/openrouter";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import { compatibleEndpoint, splitBenchModel } from "@/core/bench/providers";

// Config (não conta como lógica): ChatOpenRouter lê OPENROUTER_API_KEY do ambiente. O OpenCode Go
// fala a API da OpenAI, então vai pelo ChatOpenAI com outra baseURL e os headers que o Go pede.
// createAgent("string") não entende nenhum dos dois, então sempre passamos a instância.
// Uma instância por caso = uma sessão por conversa.
export function chatModel(id: string, opts: { maxRetries?: number } = {}) {
  const { provider, model } = splitBenchModel(id);
  if (provider === "openrouter") return new ChatOpenRouter({ model, temperature: 0, maxTokens: MAX_OUTPUT_TOKENS, siteName: "AI Lab · bancada", ...opts });
  const { baseURL, apiKey, headers } = compatibleEndpoint(provider);
  return new ChatOpenAI({ model, temperature: 0, maxTokens: MAX_OUTPUT_TOKENS, apiKey, configuration: { baseURL, defaultHeaders: headers }, ...opts });
}

type Msg = { usage_metadata?: { input_tokens?: number; output_tokens?: number } };
/** Soma os tokens de todas as mensagens da IA (cada chamada ao modelo traz o seu usage_metadata). */
export const sumUsage = (msgs: Msg[]) =>
  msgs.reduce((u, m) => ({ input: u.input + (m.usage_metadata?.input_tokens ?? 0), output: u.output + (m.usage_metadata?.output_tokens ?? 0) }), {
    input: 0,
    output: 0,
  });
