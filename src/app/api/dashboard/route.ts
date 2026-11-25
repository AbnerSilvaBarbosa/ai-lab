import { parseDashboardParams, queryDashboard } from "@/core/dashboard/query";

// Dados do painel do experimento ui-sdk. Sem LLM: só filtros fechados -> SQL -> ClickHouse.
export async function GET(req: Request) {
  const params = parseDashboardParams(new URL(req.url).searchParams);
  try {
    return Response.json(await queryDashboard(params));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Erro ao consultar o ClickHouse" },
      { status: 500 },
    );
  }
}
