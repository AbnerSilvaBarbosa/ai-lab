import "server-only";
import { createClient, type ClickHouseClient } from "@clickhouse/client";

let client: ClickHouseClient | undefined;

export function getClickHouse() {
  client ??= createClient({
    url: process.env.CLICKHOUSE_URL ?? "http://localhost:8123",
    username: process.env.CLICKHOUSE_USER ?? "ai_reader",
    password: process.env.CLICKHOUSE_PASSWORD ?? "ai_reader",
    database: process.env.CLICKHOUSE_DB ?? "escola",
  });
  return client;
}

export type Column = { name: string; type: string };
export type Row = Record<string, unknown>;

export type QueryResult = {
  sql: string;
  columns: Column[];
  rows: Row[];
  rowCount: number;
  truncated: boolean;
  elapsedMs: number;
};

const FORBIDDEN =
  /\b(insert|alter|drop|truncate|create|rename|attach|detach|optimize|grant|revoke|kill|system|set)\b/i;

/**
 * Executa uma consulta de leitura. Defesa em camadas:
 * 1. Aqui: só aceita SELECT/WITH e uma única instrução.
 * 2. No ClickHouse: o usuário `ai_reader` é readonly e só tem SELECT em `escola`.
 */
export async function runSelect(rawSql: string, maxRows = 500): Promise<QueryResult> {
  const sql = rawSql.trim().replace(/;+\s*$/, "");

  if (!/^(select|with)\b/i.test(sql)) {
    throw new Error("Apenas consultas SELECT (ou WITH ... SELECT) são permitidas.");
  }
  if (sql.includes(";")) {
    throw new Error("Envie uma única consulta, sem ';' no meio.");
  }
  if (FORBIDDEN.test(sql.replace(/'[^']*'/g, "''"))) {
    throw new Error("A consulta contém um comando não permitido.");
  }

  const started = performance.now();
  const resultSet = await getClickHouse().query({
    query: sql,
    format: "JSONCompactEachRowWithNamesAndTypes",
  });
  const [names, types, ...data] = await resultSet.json<unknown[]>();
  const elapsedMs = Math.round(performance.now() - started);

  const columns = (names as string[]).map((name, i) => ({
    name,
    type: (types as string[])[i],
  }));
  const rows = data.slice(0, maxRows).map((values) =>
    Object.fromEntries(columns.map((c, i) => [c.name, normalize(values[i], c.type)])),
  );

  return {
    sql,
    columns,
    rows,
    rowCount: data.length,
    truncated: data.length > maxRows,
    elapsedMs,
  };
}

/** Int64/UInt64/Decimal podem chegar como string; convertemos para número. */
function normalize(value: unknown, type: string): unknown {
  if (typeof value === "string" && /^(Nullable\()?(U?Int|Float|Decimal)/.test(type)) {
    const n = Number(value);
    return Number.isFinite(n) ? n : value;
  }
  return value;
}
