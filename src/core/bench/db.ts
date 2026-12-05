import "server-only";
import { Pool } from "pg";

/*
 * Postgres da bancada (docker compose up -d bench-db), com pgvector.
 * Níveis 4 a 10 guardam aqui memória, vetores, checkpoints e snapshots. Cada framework usa as próprias
 * tabelas, com prefixo: bench_aisdk_*, mastra_* (criadas pelo @mastra/pg), checkpoints do LangGraph etc.
 * Não é framework de IA, então pode ficar em src/core.
 */

export const BENCH_DB_URL = process.env.BENCH_DATABASE_URL ?? "postgres://bench:bench@localhost:5433/bench";

const g = globalThis as unknown as { __benchPool?: Pool };

/** Pool único por processo (sobrevive ao hot reload do Next em dev). */
export function benchPool(): Pool {
  g.__benchPool ??= new Pool({ connectionString: BENCH_DB_URL, max: 20 });
  return g.__benchPool;
}
