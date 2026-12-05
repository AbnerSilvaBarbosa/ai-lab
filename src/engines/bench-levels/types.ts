import type { BenchDetail, Usage } from "@/core/bench/types";

/**
 * O que o executor de um nível devolve. O executor geral (src/engines/bench.ts) mede o tempo total,
 * calcula o custo pelos tokens e monta o BenchRun.
 */
export type LevelOutcome = {
  ok: boolean;
  why?: string;
  usage: Usage;
  /** Texto mostrado na lista de execuções (resposta, CSV, emails...). */
  output: string;
  /** Métricas do nível, com as chaves de LEVEL_METRICS (src/core/bench/catalog.ts). */
  extra?: Record<string, number>;
  /** Linha extra na lista (tools, agentes, passos...). */
  trace?: string;
  /** Tempo medido pelo próprio executor, quando parte do trabalho não é do caso (ex.: indexação do RAG). */
  ms?: number;
  /** O que a demonstração do nível mostra. */
  detail?: BenchDetail;
};
