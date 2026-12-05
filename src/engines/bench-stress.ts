import "server-only";
import { spawn } from "node:child_process";
import { scoreStress, takeReports } from "@/core/bench/stress";
import type { Framework } from "@/core/bench/types";
import { BENCH } from "./bench";
import { flushLangfuse } from "./bench-langfuse";

/*
 * Nível 10: N execuções do agente de stress com até C ao mesmo tempo, num framework de cada vez
 * (para a memória medida ser só dele). Mede acerto, latência, vazão, memória, erros por tipo e
 * duplicatas do efeito colateral (idempotência).
 */

export type StressRun = { ok: boolean; ms: number; why?: string; registered: number; tools: number };
export type StressSummary = {
  framework: Framework;
  model: string;
  total: number;
  concurrency: number;
  toolFailRate: number;
  ok: number;
  p50: number;
  p95: number;
  wallMs: number;
  perSecond: number;
  heapMb: { before: number; peak: number; after: number };
  duplicates: number;
  avgTools: number;
  errors: Record<string, number>;
  runs: StressRun[];
};

const mb = (b: number) => Math.round((b / 1024 / 1024) * 10) / 10;
const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] : 0;
};
/** Agrupa mensagens de erro parecidas (sem ids e números). */
const errKey = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/[0-9a-f-]{8,}|\d+/gi, "#").slice(0, 90);

export async function runStress(opts: {
  framework: Framework;
  model: string;
  total: number;
  concurrency: number;
  toolFailRate: number;
  trace: boolean;
  signal?: AbortSignal;
}): Promise<StressSummary> {
  const { framework, model, total, concurrency, toolFailRate, trace, signal } = opts;
  const impl = BENCH[framework];
  const runs: StressRun[] = [];
  const errors: Record<string, number> = {};
  const before = process.memoryUsage().heapUsed;
  let peak = before;
  const sampler = setInterval(() => (peak = Math.max(peak, process.memoryUsage().heapUsed)), 50);
  const t0 = performance.now();

  let next = 0;
  const worker = async () => {
    while (next < total && !signal?.aborted) {
      next++;
      const runId = `stress-${framework}-${crypto.randomUUID()}`;
      const start = performance.now();
      try {
        const r = await impl.l10({ model, runId, toolFailRate, trace, signal });
        const registered = takeReports(runId);
        const s = scoreStress(r.text, registered);
        runs.push({ ...s, ms: Math.round(performance.now() - start), registered, tools: r.tools.length });
        if (!s.ok) errors[s.why ?? "erro"] = (errors[s.why ?? "erro"] ?? 0) + 1;
      } catch (e) {
        const registered = takeReports(runId);
        runs.push({ ok: false, ms: Math.round(performance.now() - start), why: "exceção", registered, tools: 0 });
        errors[errKey(e)] = (errors[errKey(e)] ?? 0) + 1;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, worker));
  clearInterval(sampler);
  const wallMs = Math.round(performance.now() - t0);
  if (trace) await flushLangfuse();

  const ms = runs.map((r) => r.ms);
  return {
    framework,
    model,
    total,
    concurrency,
    toolFailRate,
    ok: runs.filter((r) => r.ok).length,
    p50: pct(ms, 50),
    p95: pct(ms, 95),
    wallMs,
    perSecond: Math.round((runs.length / (wallMs / 1000)) * 10) / 10,
    heapMb: { before: mb(before), peak: mb(peak), after: mb(process.memoryUsage().heapUsed) },
    duplicates: runs.filter((r) => r.registered > 1).length,
    avgTools: Math.round((runs.reduce((a, r) => a + r.tools, 0) / Math.max(1, runs.length)) * 10) / 10,
    errors,
    runs,
  };
}

/** Pacotes que cada framework carrega para rodar um agente (o "cold start" é importar isso num processo novo). */
const COLD_IMPORTS: Record<Framework, string[]> = {
  "ai-sdk": ["ai", "@ai-sdk/openai-compatible"],
  mastra: ["@mastra/core/agent", "@mastra/core/tools"],
  langchain: ["langchain", "@langchain/openai"],
};

/** Cold start: tempo para importar o framework num processo Node novo e a memória (RSS) depois disso. */
export function coldStart(framework: Framework): Promise<{ importMs: number; rssMb: number }> {
  const code = `const t=performance.now();for(const m of ${JSON.stringify(COLD_IMPORTS[framework])})await import(m);console.log(JSON.stringify({importMs:Math.round(performance.now()-t),rssMb:Math.round(process.memoryUsage().rss/1048576)}))`;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", code], { cwd: process.cwd() });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", (status) => (status === 0 ? resolve(JSON.parse(out.trim().split("\n").at(-1)!)) : reject(new Error(err.slice(0, 300)))));
  });
}
