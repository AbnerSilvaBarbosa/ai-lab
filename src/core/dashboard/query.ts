import "server-only";
import { runSelect } from "@/core/data/clickhouse";
import {
  CATEGORIAS,
  DIMENSOES,
  METRICAS,
  PERIODOS,
  type Categoria,
  type Dimensao,
  type Metrica,
  type Periodo,
} from "./spec";

// SQL do painel montado a partir de listas fechadas (nada de texto livre do usuário/modelo).

const METRICA_SQL: Record<Metrica, string> = {
  receita: "round(sumIf(m.valor_pago, m.status != 'reembolsado'), 2)",
  matriculas: "count()",
  ticket_medio: "round(avgIf(m.valor_pago, m.status != 'reembolsado'), 2)",
  taxa_conclusao: "round(countIf(m.status = 'concluido') * 100 / count(), 1)",
};

const DIMENSAO_SQL: Record<Dimensao, string> = {
  mes: "formatDateTime(toStartOfMonth(m.data_matricula), '%Y-%m')",
  semana: "formatDateTime(toStartOfWeek(m.data_matricula, 1), '%Y-%m-%d')",
  categoria: "c.categoria",
  curso: "c.nome",
  uf: "a.uf",
  canal: "a.canal_aquisicao",
  pagamento: "m.metodo_pagamento",
  cupom: "if(m.cupom = '', 'Sem cupom', m.cupom)",
};

const PERIODO_SQL: Record<Periodo, string> = {
  "30d": "m.data_matricula >= now() - INTERVAL 30 DAY",
  "90d": "m.data_matricula >= now() - INTERVAL 90 DAY",
  "12m": "m.data_matricula >= now() - INTERVAL 12 MONTH",
  tudo: "1",
};

function pick<T extends string>(value: string | null, list: readonly { value: T }[], fallback: T): T {
  return list.some((o) => o.value === value) ? (value as T) : fallback;
}

export function parseDashboardParams(params: URLSearchParams) {
  return {
    metrica: pick(params.get("metrica"), METRICAS, "receita"),
    dimensao: pick(params.get("dimensao"), DIMENSOES, "mes"),
    categoria: pick(params.get("categoria"), CATEGORIAS, "todas") as Categoria,
    periodo: pick(params.get("periodo"), PERIODOS, "12m"),
  };
}

export async function queryDashboard(p: ReturnType<typeof parseDashboardParams>) {
  const temporal = DIMENSOES.find((d) => d.value === p.dimensao)!.temporal;
  const where = [
    PERIODO_SQL[p.periodo],
    p.categoria === "todas" ? "1" : `c.categoria = '${p.categoria.replace(/'/g, "''")}'`,
  ].join(" AND ");
  const from = `escola.matriculas AS m
    INNER JOIN escola.cursos AS c ON c.curso_id = m.curso_id
    INNER JOIN escola.alunos AS a ON a.aluno_id = m.aluno_id`;

  const serieSql = `SELECT ${DIMENSAO_SQL[p.dimensao]} AS grupo, ${METRICA_SQL[p.metrica]} AS valor
FROM ${from}
WHERE ${where}
GROUP BY grupo
ORDER BY ${temporal ? "grupo" : "valor DESC"}
${temporal ? "" : "LIMIT 15"}`.trim();

  const kpiSql = `SELECT
  ${METRICA_SQL.receita} AS receita,
  ${METRICA_SQL.matriculas} AS matriculas,
  ${METRICA_SQL.ticket_medio} AS ticket_medio,
  ${METRICA_SQL.taxa_conclusao} AS taxa_conclusao
FROM ${from}
WHERE ${where}`;

  const [serie, kpis] = await Promise.all([runSelect(serieSql, 500), runSelect(kpiSql, 1)]);
  return {
    params: p,
    sql: serie.sql,
    data: serie.rows,
    kpis: kpis.rows[0] ?? {},
    elapsedMs: Math.max(serie.elapsedMs, kpis.elapsedMs),
  };
}

export type DashboardData = Awaited<ReturnType<typeof queryDashboard>>;
