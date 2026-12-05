import "server-only";
import { corpusHash, RAG_CASES, RAG_DOCS, refused, scoreRag } from "@/core/bench/rag";
import type { BenchImpl, L5IngestResult } from "@/core/bench/types";
import type { LevelOutcome } from "./types";

/*
 * Nível 5: garante a base indexada (uma vez por framework e processo; a ingestão é idempotente pelo
 * corpusHash, então depois de um restart ela só confere e pula) e faz a pergunta.
 * O tempo da indexação, quando acontece, entra em extra.indexMs para não ser confundido com a pergunta.
 */

const indexing = new WeakMap<BenchImpl, Promise<L5IngestResult & { ms: number }>>();

/** Garante a base indexada (uma vez por framework e processo). A demonstração interativa também usa. */
export function ensureIndexed(impl: BenchImpl) {
  let p = indexing.get(impl);
  if (!p) {
    const t0 = performance.now();
    p = impl.l5.ingest({ docs: RAG_DOCS, corpusHash }).then((r) => ({ ...r, ms: Math.round(performance.now() - t0) }));
    p.catch(() => indexing.delete(impl)); // se falhar, a próxima execução tenta de novo
    indexing.set(impl, p);
    return p.then((r) => ({ ...r, fresh: true }));
  }
  return p.then((r) => ({ ...r, fresh: false }));
}

export async function runL5(impl: BenchImpl, caseId: string, model: string, signal?: AbortSignal): Promise<LevelOutcome> {
  const c = RAG_CASES.find((x) => x.id === caseId);
  if (!c) throw new Error(`caso ${caseId} não existe`);
  const idx = await ensureIndexed(impl);
  const t0 = performance.now(); // o tempo do caso é só a pergunta; a indexação vai em extra.indexMs
  const r = await impl.l5.ask({ model, question: c.label, signal });
  const ms = Math.round(performance.now() - t0);
  const retrieved = [...new Set(r.retrieved)];
  const hit = c.source ? retrieved.includes(c.source) : refused(r.text);
  return {
    ...scoreRag(r.text, c),
    usage: r.usage,
    output: r.text,
    extra: { hit: hit ? 1 : 0, ...(idx.fresh && !idx.skipped && { indexMs: idx.ms, chunks: idx.chunks }) },
    trace: `recuperados: ${retrieved.join(", ") || "nada"}`,
    ms,
    detail: { kind: "rag", question: c.label, chunks: r.chunks ?? [], retrieved, expectedSource: c.source, answer: r.text },
  };
}
