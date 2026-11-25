import "server-only";
import { getClickHouse } from "./clickhouse";

export type TableInfo = {
  name: string;
  comment: string;
  rows: number;
  columns: { name: string; type: string; comment: string }[];
};

let cache: { at: number; tables: TableInfo[] } | undefined;

/** Lê tabelas, colunas e comentários do ClickHouse (com cache de 5 min). */
export async function getSchema(): Promise<TableInfo[]> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.tables;

  const ch = getClickHouse();
  const [tables, columns] = await Promise.all([
    ch
      .query({
        query: `SELECT name, comment, total_rows AS rows
                FROM system.tables WHERE database = currentDatabase() ORDER BY name`,
        format: "JSONEachRow",
      })
      .then((r) => r.json<{ name: string; comment: string; rows: number | string }>()),
    ch
      .query({
        query: `SELECT table, name, type, comment
                FROM system.columns WHERE database = currentDatabase() ORDER BY table, position`,
        format: "JSONEachRow",
      })
      .then((r) => r.json<{ table: string; name: string; type: string; comment: string }>()),
  ]);

  const result = tables.map((t) => ({
    name: t.name,
    comment: t.comment,
    rows: Number(t.rows),
    columns: columns
      .filter((c) => c.table === t.name)
      .map(({ name, type, comment }) => ({ name, type, comment })),
  }));
  cache = { at: Date.now(), tables: result };
  return result;
}

/** Versão compacta do schema para colocar no prompt do modelo. */
export async function getSchemaForPrompt(): Promise<string> {
  const tables = await getSchema();
  return tables
    .map((t) => {
      const cols = t.columns
        .map((c) => `  - ${c.name} ${c.type}${c.comment ? ` -- ${c.comment}` : ""}`)
        .join("\n");
      return `escola.${t.name} (~${t.rows.toLocaleString("pt-BR")} linhas) -- ${t.comment}\n${cols}`;
    })
    .join("\n\n");
}
