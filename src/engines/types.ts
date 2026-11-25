import type { UIMessage } from "ai";
import type { Scenario } from "@/core/scenarios";

/*
 * CONTRATO de um engine de backend.
 *
 * Entrada: mensagens no formato UIMessage + cenário (prompt e ferramentas neutras) + modelo.
 * Saída: uma Response em streaming no protocolo "UI Message Stream" do AI SDK.
 *
 * Esse protocolo é o que os dois fronts entendem (useChat e assistant-ui). Por isso
 * só o `ai` é importado aqui: como TIPO do protocolo, não como framework do agente.
 * Um engine LangChain, por exemplo, roda o agente com LangChain e converte o stream
 * dele para esse protocolo (o pacote @ai-sdk/langchain faz isso).
 */
export type EngineRequest = {
  messages: UIMessage[];
  scenario: Scenario;
  /** Id do modelo no OpenRouter, ex.: "anthropic/claude-sonnet-5.5" */
  model: string;
  /** Contexto extra vindo do front (ex.: mudanças que a pessoa fez no painel). */
  context?: string;
  signal?: AbortSignal;
};

export interface ChatEngine {
  id: string;
  handle(req: EngineRequest): Promise<Response>;
}
