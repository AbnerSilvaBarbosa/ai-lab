import "server-only";
import { OpenAIEmbeddings } from "@langchain/openai";
import { PGVectorStore } from "@langchain/pgvector";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { benchPool } from "@/core/bench/db";
import { BENCH_EMBEDDING, OPENCODE_GO } from "@/core/bench/providers";
import { CHUNK, docText, formatContext, L5_SYSTEM, l5Prompt, TOP_K } from "@/core/bench/rag";
import type { BenchImpl } from "@/core/bench/types";
import { chatModel } from "./model";

// Nível 5: splitter + embeddings + vector store do ecossistema LangChain. O PGVectorStore cria a
// tabela sozinho; a resposta é uma chamada só ao chat model (o "RAG em 2 passos" da doc v1).
// O retriever como tool num createAgent também é da doc, mas aí o modelo decide se e quanto buscar.
const embeddings = new OpenAIEmbeddings({
  model: BENCH_EMBEDDING.model,
  apiKey: process.env[BENCH_EMBEDDING.apiKeyEnv],
  configuration: { baseURL: BENCH_EMBEDDING.baseURL, defaultHeaders: { "User-Agent": OPENCODE_GO.userAgent } },
});

const TABLE = "bench_langchain_l5";
let store: Promise<PGVectorStore> | undefined;
const vectorStore = () => (store ??= PGVectorStore.initialize(embeddings, { pool: benchPool(), tableName: TABLE, distanceStrategy: "cosine" }));

export const l5: BenchImpl["l5"] = {
  async ingest({ docs, corpusHash, force }) {
    const vs = await vectorStore();
    // O PGVectorStore não tem "já indexei este corpus?": o hash vai no metadata e a conferência é SQL.
    const { rows } = await benchPool().query<{ n: number }>(`select count(*)::int as n from ${TABLE} where metadata->>'corpusHash' = $1`, [corpusHash]);
    if (rows[0].n > 0 && !force) return { chunks: rows[0].n, skipped: true };

    const splitter = new RecursiveCharacterTextSplitter({ chunkSize: CHUNK.size, chunkOverlap: CHUNK.overlap });
    const chunks = await splitter.createDocuments(
      docs.map(docText),
      docs.map((d) => ({ docId: d.id, corpusHash })),
    );
    await benchPool().query(`delete from ${TABLE}`);
    await vs.addDocuments(chunks);
    return { chunks: chunks.length, skipped: false };
  },

  async ask({ model, question, signal }) {
    const hits = await (await vectorStore()).similaritySearch(question, TOP_K);
    const chunks = hits.map((d) => ({ docId: String(d.metadata.docId), text: d.pageContent }));
    const reply = await chatModel(model).invoke(
      [
        { role: "system", content: L5_SYSTEM },
        { role: "user", content: l5Prompt(question, formatContext(chunks)) },
      ],
      { signal },
    );
    return {
      text: reply.text,
      usage: { input: reply.usage_metadata?.input_tokens ?? 0, output: reply.usage_metadata?.output_tokens ?? 0 },
      retrieved: chunks.map((c) => c.docId),
      chunks: chunks.map((c) => ({ source: c.docId, text: c.text })),
    };
  },
};
