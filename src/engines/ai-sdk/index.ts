import "server-only";
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  isStepCount,
  jsonSchema,
  streamText,
  toUIMessageStream,
  tool,
  type JSONValue,
  type Tool,
  type ToolSet,
} from "ai";
import { DevToolsTelemetry } from "@ai-sdk/devtools";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { fallbackChain } from "@/core/fallback";
import type { ToolDef } from "@/core/tools/types";
import type { ChatEngine } from "../types";
import { PHOENIX_CONTEXT, phoenixTelemetry } from "./phoenix";
import { clickhouseTelemetry } from "./telemetry";

const openrouter = createOpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY,
  appName: "AI Lab",
});

/** ToolDef neutro -> tool() do AI SDK. Sem execute = o front executa (ferramenta do navegador). */
function toAiSdkTools(defs: ToolDef[]): ToolSet {
  return Object.fromEntries(
    defs.map((d) => {
      const t = tool({
        description: d.description,
        inputSchema: d.input.kind === "zod" ? d.input.schema : jsonSchema(d.input.schema),
        ...(d.execute && { execute: (input: unknown) => d.execute!(input) }),
        ...(d.toModelOutput && {
          toModelOutput: ({ output }: { output: unknown }) => ({
            type: "json" as const,
            value: d.toModelOutput!(output) as JSONValue,
          }),
        }),
      } as Tool);
      return [d.name, t];
    }),
  );
}

export const aiSdkEngine: ChatEngine = {
  id: "ai-sdk",
  async handle({ messages, scenario, instructions, model, context, signal, trace }) {
    const tools = toAiSdkTools(scenario.tools);
    const startedAt = Date.now();
    // Fallback: se o modelo pedido falhar, o OpenRouter tenta o próximo da lista no mesmo pedido.
    const chain = await fallbackChain(model);
    // Quem respondeu de fato (o último passo vale: num loop de ferramentas, cada passo pode cair num modelo).
    const served = { model: chain[0], provider: "" };

    const result = streamText({
      // `usage.include`: o OpenRouter devolve o custo real de cada passo (providerMetadata.openrouter.usage.cost).
      model: openrouter(chain[0], { usage: { include: true }, ...(chain.length > 1 && { models: chain }) }),
      instructions: context ? `${instructions}\n\n## Contexto do front\n${context}` : instructions,
      messages: await convertToModelMessages(messages),
      tools,
      // Sem limite, o provider pede o máximo do modelo (ex.: 65k) e o OpenRouter reserva crédito pra isso.
      maxOutputTokens: Number(process.env.MAX_OUTPUT_TOKENS ?? 4096),
      // Ferramentas do navegador param o loop aqui; o front devolve o resultado e reenvia.
      stopWhen: isStepCount(10),
      abortSignal: signal,
      onStepEnd: (step) => {
        served.model = step.response.modelId || served.model;
        const meta = step.providerMetadata?.openrouter as { provider?: unknown } | undefined;
        if (typeof meta?.provider === "string" && meta.provider) served.provider = meta.provider;
      },
      // Telemetria do AI SDK 7: cada run/passo/ferramenta vai pro ClickHouse (tela /observabilidade).
      // Em desenvolvimento, o DevTools oficial também grava em .devtools/ (viewer: `npm run devtools`).
      // Só as chaves de PHOENIX_CONTEXT saem do processo (viram metadado no Phoenix).
      runtimeContext: {
        chatId: trace.chatId,
        turn: trace.turn,
        scenario: scenario.id,
        promptVersion: trace.promptVersion,
        source: trace.source,
      },
      // Integrações por chamada substituem as globais, então todas ficam listadas aqui.
      telemetry: {
        functionId: scenario.id,
        includeRuntimeContext: PHOENIX_CONTEXT,
        integrations: [
          clickhouseTelemetry({ ...trace, engine: "ai-sdk", scenario: scenario.id }),
          ...(process.env.NODE_ENV !== "production" ? [DevToolsTelemetry()] : []),
          // Arize Phoenix (opcional): liga com PHOENIX_COLLECTOR_ENDPOINT.
          ...[phoenixTelemetry()].filter((t) => t !== null),
        ],
      },
    });

    return createUIMessageStreamResponse({
      stream: toUIMessageStream({
        stream: result.stream,
        tools,
        redactToolErrors: false, // mantém o erro de SQL visível (bom pra estudar)
        // Metadados da mensagem (AI SDK UI): o front recebe tokens, tempo e versão do prompt
        // junto da resposta, sem consultar nada. O sandbox de prompts mostra isso em cada coluna.
        messageMetadata: ({ part }) => {
          if (part.type === "start") return { model, promptVersion: trace.promptVersion };
          if (part.type === "finish") {
            return {
              usage: part.totalUsage,
              durationMs: Date.now() - startedAt,
              model,
              servedModel: served.model,
              servedProvider: served.provider,
              // Roteadores (openrouter/free) sempre respondem com outro id: isso não é fallback.
              fallback: !model.startsWith("openrouter/") && served.model !== model,
            };
          }
        },
        onError: (error) => {
          console.error("[engine:ai-sdk]", error);
          return error instanceof Error ? error.message : "Erro inesperado.";
        },
      }),
    });
  },
};
