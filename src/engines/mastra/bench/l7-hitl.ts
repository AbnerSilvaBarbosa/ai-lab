import "server-only";
import { Mastra } from "@mastra/core";
import type { RequestContext } from "@mastra/core/request-context";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { PostgresStore } from "@mastra/pg";
import { z } from "zod";
import { benchPool } from "@/core/bench/db";
import { assignGateways, isAmbiguous, toFinalCsv } from "@/core/bench/nf";
import type { BenchImpl } from "@/core/bench/types";
import { classificar, classified, ler, nfResult, validar } from "./l6-workflow";
import { contextFor } from "./model";

// Nível 7: o mesmo pipeline do nível 6 com um passo "aprovar" que chama suspend(). O Mastra grava o
// snapshot do run (saídas dos passos + payload da pausa) no Postgres; resume() numa Mastra nova
// relê o snapshot e roda só o que falta. Sem linhas ambíguas, o classificar não chama o LLM.

const decisions = z.object({ decisions: z.array(z.object({ id: z.string(), gateway: z.enum(["guru", "asaas"]) })) });
const pendingSchema = z.object({ pending: z.array(z.object({ id: z.string(), gateway: z.enum(["guru", "asaas"]), motivo: z.string().optional() })) });

const aprovar = createStep({
  id: "aprovar",
  inputSchema: classified,
  outputSchema: classified,
  suspendSchema: pendingSchema,
  resumeSchema: decisions,
  execute: async ({ inputData, resumeData, suspend }) => {
    if (!resumeData) {
      const pending = inputData.valid.filter(isAmbiguous).map((l) => ({ id: l.id, gateway: inputData.decided[l.id], motivo: inputData.motivos[l.id] }));
      return await suspend({ pending });
    }
    // O humano tem a palavra final: as decisões dele substituem as sugestões do LLM.
    const human = Object.fromEntries(resumeData.decisions.map((d) => [d.id, d.gateway]));
    return { ...inputData, decided: { ...inputData.decided, ...human } };
  },
});

const gerarCsv = createStep({
  id: "gerar-csv",
  inputSchema: classified,
  outputSchema: nfResult,
  execute: async ({ inputData: c }) => ({ csv: toFinalCsv(assignGateways(c.valid, c.decided)), rejected: c.rejected, llmCalls: c.llmCalls, usage: c.usage }),
});

const nfHitl = createWorkflow({ id: "bench-nf-hitl", inputSchema: z.object({ csv: z.string() }), outputSchema: nfResult })
  .then(ler)
  .then(validar)
  .then(classificar)
  .then(aprovar)
  .then(gerarCsv)
  .commit();

/** Uma Mastra nova a cada chamada: o único estado que sobrevive é o que está no Postgres (schema "l7"). */
const freshMastra = () =>
  new Mastra({ workflows: { nfHitl }, storage: new PostgresStore({ id: "bench-l7", pool: benchPool(), schemaName: "l7" }), logger: false });

export const l7: BenchImpl["l7"] = {
  async start({ model, csv, runId }) {
    const run = await freshMastra().getWorkflow("nfHitl").createRun({ runId });
    const result = await run.start({ inputData: { csv }, requestContext: contextFor(model) as RequestContext });
    if (result.status !== "suspended") throw new Error(`esperava a pausa, o workflow terminou em ${result.status}`);
    const paused = result.steps.aprovar;
    const { pending } = pendingSchema.parse(paused?.status === "suspended" ? paused.suspendPayload : undefined);
    const c = result.steps.classificar;
    return { pending, usage: c?.status === "success" ? classified.parse(c.output).usage : { input: 0, output: 0 } };
  },

  async resume({ runId, decisions }) {
    const run = await freshMastra().getWorkflow("nfHitl").createRun({ runId });
    const result = await run.resume({ step: "aprovar", resumeData: { decisions } });
    if (result.status !== "success") throw new Error(`retomada terminou em ${result.status}${"error" in result ? `: ${String(result.error)}` : ""}`);
    return { csv: result.result.csv, rejected: result.result.rejected, usage: { input: 0, output: 0 } };
  },
};
