import { z } from "zod";
import { MRR_CASES, MRR_TOOLS } from "./mrr";

/*
 * Nível 10: produção e stress. A tarefa é o agente do nível 3 com duas coisas de produção a mais:
 *   1. falha injetada na tool do banco (timeout temporário numa fração das chamadas), que o agente tem que repetir;
 *   2. uma tool com efeito colateral (registrarRelatorio), que tem que acontecer UMA vez por execução,
 *      mesmo com retries do modelo e da tool. Duplicata = bug de idempotência.
 * Roda com o modelo simulado (mock/…, /api/bench/mock/v1) para medir o framework sob 100 execuções
 * simultâneas sem custo, ou com um modelo de verdade em pouca concorrência.
 */

export const STRESS_QUESTION = "Calcule o MRR de novembro de 2026 e registre o relatório do mês.";

export const STRESS_SYSTEM =
  "Você é o analista financeiro de uma empresa de software por assinatura. Consulte o banco com consultarAssinaturas, " +
  "some o valorMensal de todas numa chamada de `calcular`, registre o resultado UMA vez com registrarRelatorio e " +
  "responda em uma frase com o valor em reais. Se o banco der falha temporária, tente de novo.";

/** Resposta certa: o MRR de novembro do nível 3. */
export const STRESS_EXPECTED = (MRR_CASES.find((c) => c.id === "mrr-nov")!.expect as { value: number }).value;

/** Retries de chamada ao modelo, iguais nos três (padrão do AI SDK). */
export const STRESS_MODEL_RETRIES = 2;

/* ------------------------------------------------------------------ efeitos colaterais e falhas */

const g = globalThis as unknown as { __benchReports?: Map<string, number>; __benchToolCalls?: Map<string, number> };
const reports = (g.__benchReports ??= new Map());
const toolCalls = (g.__benchToolCalls ??= new Map());

/** Sorteio determinístico por execução e tentativa: a mesma execução falha igual nos três frameworks. */
function hash01(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10_000) / 10_000;
}

/** As 3 tools neutras desta execução: o banco falha em `toolFailRate` das tentativas; o registro conta quantas vezes rodou. */
export function stressTools(runId: string, toolFailRate: number) {
  return {
    consultarAssinaturas: {
      ...MRR_TOOLS.consultarAssinaturas,
      execute: async (args: { mes: string }) => {
        const n = (toolCalls.get(runId) ?? 0) + 1;
        toolCalls.set(runId, n);
        if (hash01(`${runId}:${n}`) < toolFailRate) throw new Error("Falha temporária no banco (timeout). Tente de novo.");
        return MRR_TOOLS.consultarAssinaturas.execute(args);
      },
    },
    calcular: MRR_TOOLS.calcular,
    registrarRelatorio: {
      description: "Registra o relatório de MRR do mês no sistema (efeito colateral: chame uma única vez).",
      input: z.object({ mes: z.string().describe("AAAA-MM"), valor: z.number().describe("MRR em reais") }),
      execute: async ({ mes, valor }: { mes: string; valor: number }) => {
        reports.set(runId, (reports.get(runId) ?? 0) + 1);
        return { registrado: true, mes, valor };
      },
    },
  };
}

/** Quantas vezes o relatório desta execução foi registrado (o certo é 1). Limpa o contador. */
export function takeReports(runId: string) {
  const n = reports.get(runId) ?? 0;
  reports.delete(runId);
  toolCalls.delete(runId);
  return n;
}

/** Acerto: o valor certo no texto e o relatório registrado exatamente uma vez. */
export function scoreStress(text: string, registered: number): { ok: boolean; why?: string } {
  const nums = [...text.matchAll(/\d[\d.]*,\d{2}/g)].map((m) => Number(m[0].replace(/\./g, "").replace(",", ".")));
  if (registered === 0) return { ok: false, why: "não registrou o relatório" };
  if (registered > 1) return { ok: false, why: `registrou ${registered} vezes (duplicata)` };
  if (!nums.some((x) => Math.abs(x - STRESS_EXPECTED) < 0.02)) return { ok: false, why: `esperava ${STRESS_EXPECTED}` };
  return { ok: true };
}
