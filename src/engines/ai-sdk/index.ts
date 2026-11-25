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
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { ToolDef } from "@/core/tools/types";
import type { ChatEngine } from "../types";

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
  async handle({ messages, scenario, model, context, signal }) {
    const tools = toAiSdkTools(scenario.tools);
    const instructions = await scenario.instructions();

    const result = streamText({
      model: openrouter(model),
      instructions: context ? `${instructions}\n\n## Contexto do front\n${context}` : instructions,
      messages: await convertToModelMessages(messages),
      tools,
      // Sem limite, o provider pede o máximo do modelo (ex.: 65k) e o OpenRouter reserva crédito pra isso.
      maxOutputTokens: Number(process.env.MAX_OUTPUT_TOKENS ?? 4096),
      // Ferramentas do navegador param o loop aqui; o front devolve o resultado e reenvia.
      stopWhen: isStepCount(10),
      abortSignal: signal,
    });

    return createUIMessageStreamResponse({
      stream: toUIMessageStream({
        stream: result.stream,
        tools,
        redactToolErrors: false, // mantém o erro de SQL visível (bom pra estudar)
        onError: (error) => {
          console.error("[engine:ai-sdk]", error);
          return error instanceof Error ? error.message : "Erro inesperado.";
        },
      }),
    });
  },
};
