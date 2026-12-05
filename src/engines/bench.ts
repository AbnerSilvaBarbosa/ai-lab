import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { L1_PROMPTS } from "@/core/bench/chat";
import { FRAMEWORK_INFO, LEVELS } from "@/core/bench/catalog";
import { MRR_CASES, scoreMrr } from "@/core/bench/mrr";
import { costOf } from "@/core/bench/pricing";
import { SALES, scoreSale } from "@/core/bench/sales";
import { withToolLog } from "@/core/bench/tool-log";
import type { BenchImpl, BenchRun, Framework, Usage } from "@/core/bench/types";
import { aiSdkBench } from "./ai-sdk/bench";
import { LEVEL_RUNNERS } from "./bench-levels";
import { langchainBench } from "./langchain/bench";
import { mastraBench } from "./mastra/bench";

/*
 * Executor da bancada: roda UM caso de UM nível em UM framework e mede tudo do mesmo jeito
 * (relógio, tokens, custo pelo preço público, acerto pelo gabarito). Fica em src/engines porque
 * importa os três frameworks; o resto (dados, gabarito, preço) é neutro, em src/core/bench.
 */

export const BENCH: Record<Framework, BenchImpl> = { "ai-sdk": aiSdkBench, mastra: mastraBench, langchain: langchainBench };

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 500);

/** Níveis 2 a 9 (resposta inteira). As chamadas de tool do caso ficam registradas para a demonstração. */
export async function runCase(fw: Framework, level: number, caseId: string, model: string, signal?: AbortSignal): Promise<BenchRun> {
  const { result, calls } = await withToolLog(() => runCaseInner(fw, level, caseId, model, signal));
  const d = result.detail;
  return d && (d.kind === "agent" || d.kind === "supervisor") ? { ...result, detail: { ...d, calls } } : result;
}

async function runCaseInner(fw: Framework, level: number, caseId: string, model: string, signal?: AbortSignal): Promise<BenchRun> {
  const impl = BENCH[fw];
  const t0 = performance.now();
  const base = { framework: fw, level, caseId };
  try {
    if (level === 2) {
      const ex = SALES.find((s) => s.id === caseId);
      if (!ex) throw new Error(`caso ${caseId} não existe`);
      const r = await impl.l2({ model, line: ex.line, signal });
      const score = scoreSale(r.data, ex.expected);
      return {
        ...base, ...score, ms: ms(t0), usage: r.usage, costUsd: await costOf(model, r.usage), attempts: r.attempts,
        extra: { retries: r.attempts - 1 }, output: JSON.stringify(r.data),
        detail: { kind: "extract", line: ex.line, got: r.data, expected: ex.expected, attempts: r.attempts },
      };
    }
    if (level === 3) {
      const c = MRR_CASES.find((x) => x.id === caseId);
      if (!c) throw new Error(`caso ${caseId} não existe`);
      const r = await impl.l3({ model, question: c.question, signal });
      const score = scoreMrr(r.text, c.expect);
      return {
        ...base, ...score, ms: ms(t0), usage: r.usage, costUsd: await costOf(model, r.usage), tools: r.tools, steps: r.steps,
        extra: { steps: r.steps }, trace: r.tools.join(" → ") || "sem tools", output: r.text,
        detail: { kind: "agent", question: c.question, calls: [], answer: r.text },
      };
    }
    const runner = LEVEL_RUNNERS[level];
    if (runner) {
      const r = await runner(impl, caseId, model, signal);
      return {
        ...base, ok: r.ok, why: r.why, ms: r.ms ?? ms(t0), usage: r.usage, costUsd: await costOf(model, r.usage),
        extra: r.extra, trace: r.trace, output: r.output, detail: r.detail,
      };
    }
    throw new Error(`nível ${level} não roda por aqui`);
  } catch (e) {
    return { ...base, ok: false, why: "exceção", ms: ms(t0), usage: { input: 0, output: 0 }, costUsd: null, output: "", error: errText(e) };
  }
}

/** Nível 1: NDJSON com os pedaços de texto e, no fim, a execução medida (com TTFT). */
export function streamCase(fw: Framework, caseId: string, model: string, signal?: AbortSignal): ReadableStream<Uint8Array> {
  return streamPrompt(fw, caseId, L1_PROMPTS[Number(caseId)] ?? L1_PROMPTS[0], model, signal);
}

/** Nível 1 com qualquer pergunta (a demonstração interativa usa este; o benchmark, os casos fixos). */
export function streamPrompt(fw: Framework, caseId: string, prompt: string, model: string, signal?: AbortSignal): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream({
    async start(ctrl) {
      const send = (o: unknown) => ctrl.enqueue(enc.encode(`${JSON.stringify(o)}\n`));
      const t0 = performance.now();
      let ttft: number | undefined;
      let text = "";
      let usage: Usage = { input: 0, output: 0 };
      let error: string | undefined;
      try {
        for await (const ev of BENCH[fw].l1({ model, prompt, signal })) {
          if (ev.type === "text") {
            ttft ??= ms(t0);
            text += ev.text;
            send({ type: "delta", text: ev.text });
          } else usage = ev.usage;
        }
      } catch (e) {
        error = errText(e);
      }
      const run: BenchRun = {
        framework: fw, level: 1, caseId, ok: !error && text.trim().length > 0, ...(error && { why: "exceção", error }),
        ms: ms(t0), ttftMs: ttft, usage, costUsd: await costOf(model, usage), output: text,
        detail: { kind: "chat", prompt, answer: text },
      };
      send({ type: "done", run });
      ctrl.close();
    },
  });
}

const ms = (t0: number) => Math.round(performance.now() - t0);

/* ------------------------------------------------------------------ código e versões */

/** Linhas de lógica: sem import, comentário, linha vazia nem "server-only". */
function logicLines(src: string) {
  let inBlock = false;
  return src.split("\n").filter((raw) => {
    const l = raw.trim();
    if (inBlock) {
      if (l.includes("*/")) inBlock = false;
      return false;
    }
    if (l.startsWith("/*")) {
      inBlock = !l.includes("*/");
      return false;
    }
    return l && !l.startsWith("//") && !l.startsWith("import ") && !/^import\s|^\} from /.test(l) && l !== 'import "server-only";';
  }).length;
}

export async function sources() {
  const out: { framework: Framework; level: number; file: string; code: string; loc: number }[] = [];
  for (const fw of Object.keys(BENCH) as Framework[]) {
    for (const lv of LEVELS.filter((l) => l.ready && l.file)) {
      const rel = `${FRAMEWORK_INFO[fw].dir}/${lv.file}`;
      try {
        const code = await readFile(path.join(process.cwd(), rel), "utf8");
        out.push({ framework: fw, level: lv.n, file: rel, code, loc: logicLines(code) });
      } catch {
        /* build de produção sem o código-fonte: a tela mostra "—" */
      }
    }
  }
  return out;
}

export async function versions(pkgs: string[]) {
  const entries = await Promise.all(
    pkgs.map(async (p) => {
      try {
        const j = JSON.parse(await readFile(path.join(process.cwd(), "node_modules", p, "package.json"), "utf8")) as { version: string };
        return [p, j.version] as const;
      } catch {
        return [p, "?"] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}
