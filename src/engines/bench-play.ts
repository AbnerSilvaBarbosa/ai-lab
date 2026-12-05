import "server-only";
import { ambiguousIds, csvTable } from "@/core/bench/nf";
import { withToolLog } from "@/core/bench/tool-log";
import type { BenchDetail, EmailBrief, Framework, MemoryTurn, NfDecision, NfPending, Usage } from "@/core/bench/types";
import { BENCH } from "./bench";
import { ensureIndexed } from "./bench-levels/l5";

/*
 * Demonstração interativa: o mesmo código de cada framework (BenchImpl), mas com a entrada de quem está
 * usando a tela (pergunta, mensagem, CSV, briefing) em vez dos casos fixos do benchmark. Sem gabarito:
 * o que volta é o detalhe que a demonstração mostra, mais tempo e tokens.
 */

export type PlayInput =
  | { level: 2; line: string }
  | { level: 3 | 5 | 9; question: string }
  | { level: 4; userId: string; threadId: string; message: string }
  | { level: 6; csv: string }
  | { level: 7; step: "start"; csv: string }
  | { level: 7; step: "resume"; runId: string; decisions: NfDecision[] }
  | { level: 8; brief: EmailBrief };

export type PlayResult = {
  ms: number;
  usage: Usage;
  detail?: BenchDetail;
  /** Nível 4: o turno e o perfil gravado depois dele. */
  turn?: MemoryTurn;
  profile?: string | null;
  /** Nível 7, primeiro passo: a pausa. */
  runId?: string;
  pending?: NfPending[];
};

const zero: Usage = { input: 0, output: 0 };

export async function play(fw: Framework, model: string, input: PlayInput, signal?: AbortSignal): Promise<PlayResult> {
  const impl = BENCH[fw];
  const t0 = performance.now();
  const done = (r: Omit<PlayResult, "ms">): PlayResult => ({ ...r, ms: Math.round(performance.now() - t0) });

  switch (input.level) {
    case 2: {
      const r = await impl.l2({ model, line: input.line, signal });
      return done({ usage: r.usage, detail: { kind: "extract", line: input.line, got: r.data, attempts: r.attempts } });
    }
    case 3: {
      const { result: r, calls } = await withToolLog(() => impl.l3({ model, question: input.question, signal }));
      return done({ usage: r.usage, detail: { kind: "agent", question: input.question, calls, answer: r.text } });
    }
    case 4: {
      const r = await impl.l4({ model, userId: input.userId, threadId: input.threadId, message: input.message, signal });
      const profile = await impl.l4Profile({ userId: input.userId, threadId: input.threadId }).catch(() => null);
      return done({ usage: r.usage, turn: { user: input.message, assistant: r.text, inputTokens: r.usage.input, context: r.context }, profile });
    }
    case 5: {
      await ensureIndexed(impl);
      const r = await impl.l5.ask({ model, question: input.question, signal });
      const retrieved = [...new Set(r.retrieved)];
      return done({ usage: r.usage, detail: { kind: "rag", question: input.question, chunks: r.chunks ?? [], retrieved, answer: r.text } });
    }
    case 6: {
      const r = await impl.l6({ model, csv: input.csv, signal });
      return done({
        usage: r.usage,
        detail: { kind: "pipeline", input: csvTable(input.csv), output: csvTable(r.csv), rejected: r.rejected, llmIds: ambiguousIds(input.csv), steps: r.steps, truth: {} },
      });
    }
    case 7: {
      if (input.step === "start") {
        const runId = crypto.randomUUID();
        const r = await impl.l7.start({ model, csv: input.csv, runId, signal });
        return done({ usage: r.usage, runId, pending: r.pending });
      }
      const r = await impl.l7.resume({ model, runId: input.runId, decisions: input.decisions, signal });
      return done({ usage: r.usage, detail: { kind: "hitl", runId: input.runId, pending: [], decisions: input.decisions, output: csvTable(r.csv), rejected: r.rejected, resumeMs: 0 } });
    }
    case 8: {
      const r = await impl.l8({ model, brief: input.brief, signal });
      return done({ usage: r.usage, detail: { kind: "emails", brief: input.brief, emails: r.emails, cycles: r.cycles, llmCalls: r.llmCalls } });
    }
    case 9: {
      const { result: r, calls } = await withToolLog(() => impl.l9({ model, question: input.question, signal }));
      return done({ usage: r.usage, detail: { kind: "supervisor", question: input.question, agents: r.agents, calls, answer: r.text } });
    }
  }
  return done({ usage: zero });
}
