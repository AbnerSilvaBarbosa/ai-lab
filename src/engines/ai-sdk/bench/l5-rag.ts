import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { embed, embedMany, generateText } from "ai";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import { benchPool } from "@/core/bench/db";
import { BENCH_EMBEDDING, OPENCODE_GO } from "@/core/bench/providers";
import { CHUNK, docText, formatContext, L5_SYSTEM, l5Prompt, TOP_K } from "@/core/bench/rag";
import type { BenchImpl } from "@/core/bench/types";
import { benchModel } from "./model";

// Nível 5: o AI SDK dá embed/embedMany e para por aí. Chunking, tabela pgvector, busca por cosseno
// e montagem do prompt são nossos (SQL na mão).
const embedder = createOpenAICompatible({
  name: "opencode-go",
  baseURL: BENCH_EMBEDDING.baseURL,
  apiKey: process.env[BENCH_EMBEDDING.apiKeyEnv],
  headers: { "User-Agent": OPENCODE_GO.userAgent },
}).embeddingModel(BENCH_EMBEDDING.model);

const TABLE = "bench_aisdk_l5_chunks";
const vec = (v: number[]) => `[${v.join(",")}]`;

/** Janela de CHUNK.size caracteres, cortando no último espaço, com CHUNK.overlap de sobreposição. */
function chunk(text: string) {
  const out: string[] = [];
  for (let start = 0; start < text.length; ) {
    let end = Math.min(start + CHUNK.size, text.length);
    if (end < text.length) end = text.lastIndexOf(" ", end) > start ? text.lastIndexOf(" ", end) : end;
    out.push(text.slice(start, end).trim());
    if (end >= text.length) break;
    start = Math.max(end - CHUNK.overlap, start + 1);
  }
  return out;
}

export const l5: BenchImpl["l5"] = {
  async ingest({ docs, corpusHash, force }) {
    const db = benchPool();
    await db.query(`create extension if not exists vector;
      create table if not exists ${TABLE} (id serial primary key, corpus_hash text not null, doc_id text not null, content text not null, embedding vector(${BENCH_EMBEDDING.dimensions}) not null)`);
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from ${TABLE} where corpus_hash = $1`, [corpusHash]);
    if (rows[0].n > 0 && !force) return { chunks: rows[0].n, skipped: true };

    const pieces = docs.flatMap((d) => chunk(docText(d)).map((content) => ({ docId: d.id, content })));
    const { embeddings } = await embedMany({ model: embedder, values: pieces.map((p) => p.content) });
    // Numa transação: se cair no meio, não sobra índice pela metade marcado com o hash certo.
    const client = await db.connect();
    try {
      await client.query("begin");
      await client.query(`delete from ${TABLE}`);
      for (const [i, p] of pieces.entries()) {
        await client.query(`insert into ${TABLE} (corpus_hash, doc_id, content, embedding) values ($1, $2, $3, $4)`, [corpusHash, p.docId, p.content, vec(embeddings[i])]);
      }
      await client.query("commit");
    } catch (e) {
      await client.query("rollback");
      throw e;
    } finally {
      client.release();
    }
    return { chunks: pieces.length, skipped: false };
  },

  async ask({ model, question, signal }) {
    const { embedding } = await embed({ model: embedder, value: question, abortSignal: signal });
    const { rows } = await benchPool().query<{ doc_id: string; content: string }>(
      `select doc_id, content from ${TABLE} order by embedding <=> $1 limit $2`,
      [vec(embedding), TOP_K],
    );
    const result = await generateText({
      model: benchModel(model),
      system: L5_SYSTEM,
      prompt: l5Prompt(question, formatContext(rows.map((r) => ({ docId: r.doc_id, text: r.content })))),
      temperature: 0,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      abortSignal: signal,
    });
    return {
      text: result.text,
      usage: { input: result.usage.inputTokens ?? 0, output: result.usage.outputTokens ?? 0 },
      retrieved: rows.map((r) => r.doc_id),
      chunks: rows.map((r) => ({ source: r.doc_id, text: r.content })),
    };
  },
};
