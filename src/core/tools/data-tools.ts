import "server-only";
import { z } from "zod";
import { runSelect, type Row } from "@/core/data/clickhouse";
import { serverTool } from "./types";

/*
 * Ferramentas de dados (ClickHouse). Os números NUNCA vêm do modelo:
 * ele só decide "o que perguntar ao banco" e "como mostrar".
 * Os tipos das saídas ficam em ./outputs.ts para o front poder importar.
 */

const sql = z
  .string()
  .describe("Uma única consulta SELECT no dialeto do ClickHouse, usando tabelas escola.*");

const format = z
  .enum(["number", "currency", "percent", "text"])
  .describe("currency = BRL; percent = valor já em 0-100");

function sample(rows: Row[], limit = 40) {
  return { amostra: rows.slice(0, limit), totalLinhas: rows.length };
}

export const chartInput = z.object({
  title: z.string(),
  description: z.string().optional().describe("Subtítulo curto explicando o recorte"),
  chartType: z.enum(["line", "area", "bar", "pie"]),
  sql,
  xKey: z.string().describe("Nome da coluna do eixo X (ou das fatias, no pie)"),
  series: z
    .array(z.object({ key: z.string(), label: z.string() }))
    .min(1)
    .max(6)
    .describe("Colunas numéricas a plotar. Pie usa só a primeira."),
  stacked: z.boolean().optional(),
  valueFormat: format.default("number"),
});

export const kpiInput = z.object({
  title: z.string().optional(),
  sql,
  items: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        format,
        hint: z.string().optional().describe("Texto pequeno de contexto abaixo do número"),
      }),
    )
    .min(1)
    .max(6),
});

export const tableInput = z.object({
  title: z.string(),
  description: z.string().optional(),
  sql,
  columns: z
    .array(z.object({ key: z.string(), label: z.string(), format }))
    .min(1)
    .max(10)
    .describe("Colunas a exibir, na ordem"),
});

export const runQuery = serverTool({
  name: "runQuery",
  description:
    "Explora os dados: roda um SELECT e devolve as linhas para VOCÊ analisar. " +
    "Use para descobrir valores, checar hipóteses ou validar colunas antes de visualizar. " +
    "O usuário vê só um resumo discreto desta chamada.",
  schema: z.object({
    objetivo: z.string().describe("Em uma frase, o que você quer descobrir"),
    sql,
  }),
  execute: async ({ sql }) => runSelect(sql, 200),
  toModelOutput: (o) => ({ colunas: o.columns, ...sample(o.rows, 60) }),
});

export const showChart = serverTool({
  name: "showChart",
  description:
    "Mostra um gráfico ao usuário com dados de uma consulta. " +
    "line/area para séries temporais, bar para comparar categorias, pie para composição com até 6 fatias. " +
    "A consulta deve devolver a coluna do eixo X e uma coluna por série, já ordenada.",
  schema: chartInput,
  execute: async (input) => {
    const r = await runSelect(input.sql, 500);
    assertColumns(r.columns, [input.xKey, ...input.series.map((s) => s.key)]);
    return { ...input, data: r.rows, elapsedMs: r.elapsedMs };
  },
  toModelOutput: (o) => ({ exibido: "gráfico renderizado para o usuário", ...sample(o.data) }),
});

export const showKpis = serverTool({
  name: "showKpis",
  description:
    "Mostra cartões de indicadores (KPIs) com números de destaque. " +
    "A consulta deve devolver UMA linha; cada item aponta para uma coluna.",
  schema: kpiInput,
  execute: async (input) => {
    const r = await runSelect(input.sql, 1);
    assertColumns(r.columns, input.items.map((i) => i.key));
    return { ...input, values: r.rows[0] ?? {}, elapsedMs: r.elapsedMs };
  },
  toModelOutput: (o) => ({ exibido: "KPIs renderizados", valores: o.values }),
});

export const showTable = serverTool({
  name: "showTable",
  description:
    "Mostra uma tabela ao usuário (rankings, listas detalhadas). Limite a consulta a no máximo 50 linhas.",
  schema: tableInput,
  execute: async (input) => {
    const r = await runSelect(input.sql, 50);
    assertColumns(r.columns, input.columns.map((c) => c.key));
    return { ...input, rows: r.rows, elapsedMs: r.elapsedMs };
  },
  toModelOutput: (o) => ({ exibido: "tabela renderizada", ...sample(o.rows) }),
});

function assertColumns(columns: { name: string }[], expected: string[]) {
  const names = new Set(columns.map((c) => c.name));
  const missing = expected.filter((k) => !names.has(k));
  if (missing.length) {
    throw new Error(
      `Colunas ${missing.join(", ")} não existem no resultado. Colunas retornadas: ${[...names].join(", ")}. ` +
        "Ajuste os aliases do SQL ou as chaves.",
    );
  }
}
