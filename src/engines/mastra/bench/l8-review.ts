import "server-only";
import { Agent } from "@mastra/core/agent";
import type { RequestContext } from "@mastra/core/request-context";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import { checkEmail, combineReview, MAX_CYCLES, REVIEW_SCHEMA, REVIEW_SYSTEM, reviewPrompt, TONS, WRITER_SYSTEM, writerPrompt, type Tom } from "@/core/bench/emails";
import type { BenchImpl } from "@/core/bench/types";
import { contextFor, modelFromContext, type BenchContext } from "./model";

// Nível 8: um workflow. O corpo do laço é um sub-workflow "ciclo": .parallel() com um passo por tom
// (gera + revisa; se o tom já foi aprovado, devolve o que tinha sem chamar o LLM) e um passo que junta.
// .dountil() repete o ciclo até todos aprovados ou MAX_CYCLES. O estado entre iterações vai tipado no schema.
const writer = new Agent({ id: "bench-email-writer", name: "Redator", instructions: WRITER_SYSTEM, model: modelFromContext });
const reviewer = new Agent({ id: "bench-email-reviewer", name: "Revisor", instructions: REVIEW_SYSTEM, model: modelFromContext });

const usageSchema = z.object({ input: z.number(), output: z.number() });
const emailSchema = z.object({ tom: z.string(), texto: z.string(), aprovado: z.boolean(), feedback: z.string().optional() });
const briefSchema = z.object({ produto: z.string(), publico: z.string(), oferta: z.string(), link: z.string(), obrigatorios: z.array(z.string()) });
const loopSchema = z.object({ brief: briefSchema, emails: z.array(emailSchema), cycles: z.number(), llmCalls: z.number(), usage: usageSchema });
const toneOut = z.object({ email: emailSchema, llmCalls: z.number(), usage: usageSchema });

const settings = { temperature: 0, maxOutputTokens: MAX_OUTPUT_TOKENS };
const toneStep = (tom: Tom) =>
  createStep({
    id: tom,
    inputSchema: loopSchema,
    outputSchema: toneOut,
    execute: async ({ inputData, requestContext }) => {
      const prev = inputData.emails.find((e) => e.tom === tom);
      if (prev?.aprovado) return { email: prev, llmCalls: 0, usage: { input: 0, output: 0 } };
      const ctx = { requestContext: requestContext as RequestContext<BenchContext>, modelSettings: settings };
      const draft = await writer.generate(writerPrompt(inputData.brief, tom, prev?.feedback, prev?.texto), ctx);
      const texto = draft.text.trim();
      // Revisor com saída estruturada; se o JSON falhar, conta como reprovado (sem retry, igual nos três).
      const review = await reviewer
        .generate(reviewPrompt(inputData.brief, tom, texto), { ...ctx, structuredOutput: { schema: REVIEW_SCHEMA, errorStrategy: "strict" } })
        .catch(() => null);
      return {
        email: { tom, texto, ...combineReview(checkEmail(texto, inputData.brief), review?.object ?? null) },
        llmCalls: 2,
        usage: {
          input: (draft.usage?.inputTokens ?? 0) + (review?.usage?.inputTokens ?? 0),
          output: (draft.usage?.outputTokens ?? 0) + (review?.usage?.outputTokens ?? 0),
        },
      };
    },
  });

const merge = createStep({
  id: "juntar",
  inputSchema: z.object(Object.fromEntries(TONS.map((t) => [t, toneOut])) as Record<Tom, typeof toneOut>),
  outputSchema: loopSchema,
  execute: async ({ inputData, getInitData }) => {
    const prev = getInitData<z.infer<typeof loopSchema>>();
    const outs = TONS.map((t) => inputData[t]);
    return {
      brief: prev.brief,
      emails: outs.map((o) => o.email),
      cycles: prev.cycles + 1,
      llmCalls: prev.llmCalls + outs.reduce((a, o) => a + o.llmCalls, 0),
      usage: outs.reduce((a, o) => ({ input: a.input + o.usage.input, output: a.output + o.usage.output }), prev.usage),
    };
  },
});

const cycle = createWorkflow({ id: "bench-email-ciclo", inputSchema: loopSchema, outputSchema: loopSchema })
  .parallel(TONS.map(toneStep))
  .then(merge)
  .commit();

const emailWorkflow = createWorkflow({ id: "bench-emails", inputSchema: z.object({ brief: briefSchema }), outputSchema: loopSchema })
  .map(async ({ inputData }) => ({ brief: inputData.brief, emails: [], cycles: 0, llmCalls: 0, usage: { input: 0, output: 0 } }))
  .dountil(cycle, async ({ inputData }) => inputData.cycles >= MAX_CYCLES || inputData.emails.every((e: { aprovado: boolean }) => e.aprovado))
  .commit();

export const l8: BenchImpl["l8"] = async ({ model, brief, signal }) => {
  const run = await emailWorkflow.createRun();
  signal?.addEventListener("abort", () => void run.cancel());
  const result = await run.start({ inputData: { brief }, requestContext: contextFor(model) as RequestContext });
  if (result.status !== "success") throw new Error(`workflow terminou como ${result.status}${"error" in result ? `: ${String(result.error)}` : ""}`);
  const { emails, cycles, llmCalls, usage } = result.result;
  return { emails, cycles, llmCalls, usage };
};
