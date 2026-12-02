import "server-only";
import { generateText, Output } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { z } from "zod";
import { toAnswers } from "@/core/decisions/normalize";
import { optionKeys } from "@/core/decisions/triage";
import type { DecisionRun, QuestionSet } from "@/core/decisions/types";
import { phoenixTelemetry } from "./phoenix";

/*
 * O "LLM de referência" da tela de decisões: o mesmo modelo de chat do lab respondendo as
 * mesmas perguntas, com saída estruturada (`Output.object` do AI SDK). Ele precisa escrever as
 * probabilidades como texto, token a token. É isso que a comparação mostra: mais lento e com
 * números que ninguém calibrou.
 */

const openrouter = createOpenRouter({ apiKey: process.env.OPENROUTER_API_KEY, appName: "AI Lab" });

function describe(questions: QuestionSet) {
  return Object.entries(questions)
    .map(([id, q]) => {
      const opts =
        q.type === "choice"
          ? Object.entries(q.criteria).map(([k, d]) => `  - "${k}": ${d ?? ""}`)
          : q.type === "score"
            ? q.criteria.map((d, i) => `  - "${i}": ${d}`)
            : [`  - "sim"`, `  - "nao"`];
      return `${id}: ${q.instructions}\n${opts.join("\n")}`;
    })
    .join("\n\n");
}

export async function decideWithLlm(model: string, state: string, questions: QuestionSet, signal?: AbortSignal): Promise<DecisionRun> {
  const started = performance.now();
  const base: DecisionRun = { engine: "llm", model, ok: false, ms: 0, answers: {} };
  const schema = z.object(
    Object.fromEntries(
      Object.entries(questions).map(([id, q]) => [
        id,
        z.object(Object.fromEntries(optionKeys(q).map((k) => [k, z.number()]))),
      ]),
    ),
  );
  const phoenix = phoenixTelemetry();
  try {
    const result = await generateText({
      model: openrouter(model, { usage: { include: true } }),
      temperature: 0,
      // Modelos com raciocínio gastam tokens pensando antes do JSON: limite igual ao do chat.
      maxOutputTokens: Number(process.env.MAX_OUTPUT_TOKENS ?? 4096),
      abortSignal: signal,
      output: Output.object({ schema }),
      // Também aparece no Arize Phoenix, quando ligado (PHOENIX_COLLECTOR_ENDPOINT).
      ...(phoenix && { telemetry: { functionId: "decisoes-llm", integrations: [phoenix] } }),
      system:
        "Você classifica mensagens de alunos de uma escola online. Para cada pergunta, distribua a probabilidade " +
        "entre as opções listadas (números de 0 a 1 que somam 1), refletindo sua certeza. Use exatamente as chaves dadas.",
      prompt: `Mensagem:\n${state}\n\nPerguntas:\n${describe(questions)}`,
    });
    const probs = result.output as Record<string, Record<string, number>>;
    const cost = (result.providerMetadata?.openrouter as { usage?: { cost?: number } } | undefined)?.usage?.cost;
    return {
      ...base,
      ok: true,
      ms: Math.round(performance.now() - started),
      model: result.response.modelId ?? model,
      usage: { input: result.usage.inputTokens ?? 0, output: result.usage.outputTokens ?? 0 },
      ...(typeof cost === "number" && { costUsd: cost }),
      answers: toAnswers(
        questions,
        Object.fromEntries(Object.entries(probs ?? {}).map(([id, p]) => [id, { probabilities: p }])),
      ),
    };
  } catch (e) {
    return { ...base, ms: Math.round(performance.now() - started), error: e instanceof Error ? e.message.slice(0, 300) : String(e) };
  }
}
