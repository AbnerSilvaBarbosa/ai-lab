// Tipos das saídas das ferramentas, sem dependências de servidor: o front importa daqui.
import type { z } from "zod";
import type { chartInput, kpiInput, tableInput } from "./data-tools";

type Row = Record<string, unknown>;

export type ChartOutput = z.output<typeof chartInput> & { data: Row[]; elapsedMs: number };
export type KpiOutput = z.output<typeof kpiInput> & { values: Row; elapsedMs: number };
export type TableOutput = z.output<typeof tableInput> & { rows: Row[]; elapsedMs: number };
export type QueryOutput = {
  sql: string;
  columns: { name: string; type: string }[];
  rows: Row[];
  rowCount: number;
  truncated: boolean;
  elapsedMs: number;
};
