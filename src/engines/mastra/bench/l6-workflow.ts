import "server-only";
import { Agent } from "@mastra/core/agent";
import type { RequestContext } from "@mastra/core/request-context";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import {
  assignGateways, isAmbiguous, NF_CLASSIFY_SCHEMA, NF_CLASSIFY_SYSTEM, nfClassifyPrompt, parseCsv, toFinalCsv, validateRows,
} from "@/core/bench/nf";
import type { BenchImpl } from "@/core/bench/types";
import { contextFor, modelFromContext } from "./model";

// Nível 6: createWorkflow com passos tipados por Zod. ler → validar → .branch() (com ou sem LLM) → gerar-csv.
// Só o passo "classificar" chama o modelo; o resto é determinístico e testável sem LLM.

const gateway = z.enum(["guru", "asaas"]);
const usage = z.object({ input: z.number(), output: z.number() });
const line = z.object({
  id: z.string(), data: z.string(), cliente: z.string(), documento: z.string(), valor: z.number(), origem: gateway.nullable(), descricao: z.string(),
});
const rejected = z.array(z.object({ id: z.string(), motivo: z.string() }));
export const validated = z.object({ valid: z.array(line), rejected });
export const classified = validated.extend({
  decided: z.record(z.string(), gateway),
  motivos: z.record(z.string(), z.string()),
  llmCalls: z.number(),
  usage,
});

export const classifier = new Agent({ id: "bench-nf", name: "Classificador de gateway", instructions: NF_CLASSIFY_SYSTEM, model: modelFromContext });

export const ler = createStep({
  id: "ler",
  inputSchema: z.object({ csv: z.string() }),
  outputSchema: z.object({ rows: z.array(z.object({ id: z.string(), data: z.string(), cliente: z.string(), documento: z.string(), valor: z.string(), origem: z.string(), descricao: z.string() })) }),
  execute: async ({ inputData }) => ({ rows: parseCsv(inputData.csv) }),
});

export const validar = createStep({
  id: "validar",
  inputSchema: ler.outputSchema,
  outputSchema: validated,
  execute: async ({ inputData }) => validateRows(inputData.rows),
});

/** Uma chamada por linha ambígua, em paralelo. O requestContext (modelo + sessão) vem do run.start. */
export const classificar = createStep({
  id: "classificar",
  inputSchema: validated,
  outputSchema: classified,
  execute: async ({ inputData, requestContext, abortSignal }) => {
    const ambiguous = inputData.valid.filter(isAmbiguous);
    const results = await Promise.all(
      ambiguous.map(async (l) => {
        const r = await classifier.generate(nfClassifyPrompt(l), {
          structuredOutput: { schema: NF_CLASSIFY_SCHEMA, errorStrategy: "strict" },
          requestContext,
          modelSettings: { temperature: 0, maxOutputTokens: MAX_OUTPUT_TOKENS },
          abortSignal,
        });
        return { id: l.id, ...r.object, input: r.usage?.inputTokens ?? 0, output: r.usage?.outputTokens ?? 0 };
      }),
    );
    return {
      ...inputData,
      decided: Object.fromEntries(results.map((r) => [r.id, r.gateway])),
      motivos: Object.fromEntries(results.map((r) => [r.id, r.motivo])),
      llmCalls: results.length,
      usage: { input: results.reduce((a, r) => a + r.input, 0), output: results.reduce((a, r) => a + r.output, 0) },
    };
  },
});

const semLlm = createStep({
  id: "sem-llm",
  inputSchema: validated,
  outputSchema: classified,
  execute: async ({ inputData }) => ({ ...inputData, decided: {}, motivos: {}, llmCalls: 0, usage: { input: 0, output: 0 } }),
});

export const nfResult = z.object({ csv: z.string(), rejected, llmCalls: z.number(), usage });

const gerarCsv = createStep({
  id: "gerar-csv",
  inputSchema: z.object({ classificar: classified.optional(), "sem-llm": classified.optional() }),
  outputSchema: nfResult,
  execute: async ({ inputData }) => {
    const c = inputData.classificar ?? inputData["sem-llm"];
    if (!c) throw new Error("nenhum ramo rodou");
    return { csv: toFinalCsv(assignGateways(c.valid, c.decided)), rejected: c.rejected, llmCalls: c.llmCalls, usage: c.usage };
  },
});

const nfWorkflow = createWorkflow({ id: "bench-nf", inputSchema: z.object({ csv: z.string() }), outputSchema: nfResult })
  .then(ler)
  .then(validar)
  .branch([
    [async ({ inputData }) => inputData.valid.some(isAmbiguous), classificar],
    [async ({ inputData }) => !inputData.valid.some(isAmbiguous), semLlm],
  ])
  .then(gerarCsv)
  .commit();

export const l6: BenchImpl["l6"] = async ({ model, csv }) => {
  const run = await nfWorkflow.createRun();
  const result = await run.start({ inputData: { csv }, requestContext: contextFor(model) as RequestContext });
  if (result.status !== "success") throw new Error(`workflow terminou em ${result.status}${"error" in result ? `: ${String(result.error)}` : ""}`);
  return { ...result.result, steps: Object.keys(result.steps).filter((s) => s !== "input") };
};
