import "server-only";
import { Agent } from "@mastra/core/agent";
import { ModelRouterEmbeddingModel } from "@mastra/core/llm";
import { PgVector } from "@mastra/pg";
import { MDocument } from "@mastra/rag";
import { embed, embedMany } from "ai";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import { BENCH_DB_URL } from "@/core/bench/db";
import { BENCH_EMBEDDING, OPENCODE_GO } from "@/core/bench/providers";
import { CHUNK, docText, formatContext, L5_SYSTEM, l5Prompt, TOP_K } from "@/core/bench/rag";
import type { BenchImpl } from "@/core/bench/types";
import { contextFor, modelFromContext } from "./model";

// Nível 5: o caminho da doc do Mastra. MDocument faz o chunking, o roteador de embeddings aceita
// qualquer API compatível com a OpenAI, PgVector cuida da tabela e da busca, e um Agent responde.
// (Existe createVectorQueryTool, mas nele o próprio LLM escolhe o topK: aqui o top-K é fixo nos três.)
const embedder = new ModelRouterEmbeddingModel({
  id: `opencode-go/${BENCH_EMBEDDING.model}`,
  url: BENCH_EMBEDDING.baseURL,
  apiKey: process.env[BENCH_EMBEDDING.apiKeyEnv],
  headers: { "User-Agent": OPENCODE_GO.userAgent },
});

const store = new PgVector({ id: "bench-l5", connectionString: BENCH_DB_URL });

const answerer = new Agent({ id: "bench-rag", name: "Base de conhecimento", instructions: L5_SYSTEM, model: modelFromContext });

// O hash do corpus vai no nome do índice: se o índice existe e tem vetores, a base já está indexada.
const indexOf = (hash: string) => `bench_mastra_l5_${hash}`;
let current: string | undefined;

export const l5: BenchImpl["l5"] = {
  async ingest({ docs, corpusHash, force }) {
    const indexName = indexOf(corpusHash);
    current = indexName;
    const existing = await store.listIndexes();
    if (existing.includes(indexName) && !force) {
      const { count } = await store.describeIndex({ indexName });
      if (count > 0) return { chunks: count, skipped: true };
    }
    // Índices de corpus antigos saem; o atual é recriado do zero.
    for (const old of existing.filter((i) => i.startsWith("bench_mastra_l5_"))) await store.deleteIndex({ indexName: old });

    const chunks = (
      await Promise.all(docs.map((d) => MDocument.fromText(docText(d), { docId: d.id }).chunk({ strategy: "recursive", maxSize: CHUNK.size, overlap: CHUNK.overlap })))
    ).flat();
    const { embeddings } = await embedMany({ model: embedder, values: chunks.map((c) => c.text) });
    await store.createIndex({ indexName, dimension: BENCH_EMBEDDING.dimensions, metric: "cosine" });
    await store.upsert({ indexName, vectors: embeddings, metadata: chunks.map((c) => ({ docId: c.metadata.docId, text: c.text })) });
    return { chunks: chunks.length, skipped: false };
  },

  async ask({ model, question, signal }) {
    if (!current) throw new Error("base não indexada");
    const { embedding } = await embed({ model: embedder, value: question, abortSignal: signal });
    const hits = await store.query({ indexName: current, queryVector: embedding, topK: TOP_K });
    const chunks = hits.map((h) => ({ docId: String(h.metadata?.docId), text: String(h.metadata?.text) }));
    const result = await answerer.generate(l5Prompt(question, formatContext(chunks)), {
      requestContext: contextFor(model),
      modelSettings: { temperature: 0, maxOutputTokens: MAX_OUTPUT_TOKENS },
      abortSignal: signal,
    });
    return {
      text: result.text,
      usage: { input: result.usage?.inputTokens ?? 0, output: result.usage?.outputTokens ?? 0 },
      retrieved: chunks.map((c) => c.docId),
      chunks: chunks.map((c) => ({ source: c.docId, text: c.text })),
    };
  },
};
