import { L1_PROMPTS } from "@/core/bench/chat";
import { VERSION_PKGS } from "@/core/bench/catalog";
import { MRR_CASES } from "@/core/bench/mrr";
import { SALES } from "@/core/bench/sales";
import { MEMORY_CASES } from "@/core/bench/memory";
import { RAG_CASES } from "@/core/bench/rag";
import { NF_CASES } from "@/core/bench/nf";
import { EMAIL_CASES } from "@/core/bench/emails";
import { SUPERVISOR_CASES } from "@/core/bench/supervisor";

const brief = (cs: { id: string; label: string }[]) => cs.map(({ id, label }) => ({ id, label }));
import { sources, versions } from "@/engines/bench";

/** Tudo que a tela precisa antes de rodar: casos, código de cada nível (com linhas) e versões exatas. */
export async function GET() {
  return Response.json({
    cases: {
      1: L1_PROMPTS.map((q, i) => ({ id: String(i), label: q })),
      2: SALES.map((s) => ({ id: s.id, label: s.line, expected: s.expected })),
      3: MRR_CASES.map((c) => ({ id: c.id, label: c.question, expected: c.expect })),
      4: brief(MEMORY_CASES),
      5: brief(RAG_CASES),
      6: brief(NF_CASES),
      7: brief(NF_CASES),
      8: brief(EMAIL_CASES),
      9: brief(SUPERVISOR_CASES),
    },
    sources: await sources(),
    versions: await versions(VERSION_PKGS),
    // Exemplos prontos para a demonstração interativa (CSV dos lotes e briefings).
    examples: {
      nf: NF_CASES.map(({ id, label, csv }) => ({ id, label, csv })),
      emails: EMAIL_CASES.map(({ id, label, brief }) => ({ id, label, brief })),
    },
    langfuse: !!(process.env.LANGFUSE_BASE_URL && process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY),
  });
}
