import "server-only";
import { EMAIL_CASES, scoreEmails, TONS } from "@/core/bench/emails";
import type { BenchImpl } from "@/core/bench/types";
import type { LevelOutcome } from "./types";

// Nível 8: um briefing → 3 emails revisados. Quem pontua são as regras determinísticas (scoreEmails).
export async function runL8(impl: BenchImpl, caseId: string, model: string, signal?: AbortSignal): Promise<LevelOutcome> {
  const c = EMAIL_CASES.find((x) => x.id === caseId);
  if (!c) throw new Error(`caso ${caseId} não existe`);
  const r = await impl.l8({ model, brief: c.brief, signal });
  const score = scoreEmails(r, c.brief);
  const approved = r.emails.filter((e) => e.aprovado).length;
  const ordered = TONS.flatMap((t) => r.emails.filter((e) => e.tom === t));
  return {
    ...score,
    usage: r.usage,
    output: ordered.map((e) => `[${e.tom}${e.aprovado ? " ✓" : " ✗"}] ${e.texto.replace(/\s+/g, " ").slice(0, 160)}`).join("\n"),
    extra: { cycles: r.cycles, llmCalls: r.llmCalls, approved },
    trace: `${r.cycles} ${r.cycles === 1 ? "ciclo" : "ciclos"} · ${approved}/${TONS.length} aprovados pelo revisor · ${r.llmCalls} chamadas ao LLM`,
    detail: { kind: "emails", brief: c.brief, emails: ordered, cycles: r.cycles, llmCalls: r.llmCalls },
  };
}
