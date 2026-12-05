import "server-only";
import { generateText, NoObjectGeneratedError, Output } from "ai";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import { checkEmail, combineReview, MAX_CYCLES, REVIEW_SCHEMA, REVIEW_SYSTEM, reviewPrompt, TONS, WRITER_SYSTEM, writerPrompt, type Tom } from "@/core/bench/emails";
import type { BenchImpl, L8Email, Usage } from "@/core/bench/types";
import { benchModel } from "./model";

// Nível 8: Promise.all para gerar e revisar em paralelo, e um laço com limite para o ciclo.
// Sem framework de workflow: o "estado entre iterações" é um objeto nosso.
export const l8: BenchImpl["l8"] = async ({ model, brief, signal }) => {
  const usage: Usage = { input: 0, output: 0 };
  let llmCalls = 0;
  const call = async <T>(run: () => Promise<{ usage: { inputTokens?: number; outputTokens?: number } } & T>) => {
    const r = await run();
    llmCalls++;
    usage.input += r.usage.inputTokens ?? 0;
    usage.output += r.usage.outputTokens ?? 0;
    return r;
  };
  const opts = { temperature: 0, maxOutputTokens: MAX_OUTPUT_TOKENS, abortSignal: signal };

  const emails = new Map<Tom, L8Email>();
  let cycles = 0;
  while (cycles < MAX_CYCLES) {
    cycles++;
    // Ciclo: gera e revisa em paralelo só os emails ainda não aprovados (no 1º, os 3 tons).
    await Promise.all(
      TONS.filter((t) => !emails.get(t)?.aprovado).map(async (tom) => {
        const prev = emails.get(tom);
        const draft = await call(() => generateText({ model: benchModel(model), system: WRITER_SYSTEM, prompt: writerPrompt(brief, tom, prev?.feedback, prev?.texto), ...opts }));
        const texto = draft.text.trim();
        // Revisor LLM com saída estruturada; se o JSON falhar, conta como reprovado (sem retry, igual nos três).
        const llm = await call(() =>
          generateText({ model: benchModel(model), system: REVIEW_SYSTEM, prompt: reviewPrompt(brief, tom, texto), output: Output.object({ schema: REVIEW_SCHEMA }), ...opts }),
        ).then(
          (r) => r.output,
          (e) => {
            if (!NoObjectGeneratedError.isInstance(e)) throw e;
            llmCalls++;
            usage.input += e.usage?.inputTokens ?? 0;
            usage.output += e.usage?.outputTokens ?? 0;
            return null;
          },
        );
        emails.set(tom, { tom, texto, ...combineReview(checkEmail(texto, brief), llm) });
      }),
    );
    if (TONS.every((t) => emails.get(t)?.aprovado)) break;
  }
  return { emails: TONS.map((t) => emails.get(t)!), cycles, llmCalls, usage };
};
