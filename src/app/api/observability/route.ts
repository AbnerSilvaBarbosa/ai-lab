import { getOverview, parseRange } from "@/core/observability/store";

// Visão geral: totais, por modelo, por ferramenta, série no tempo e os últimos runs.
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  try {
    return Response.json(await getOverview(parseRange(sp.get("range")), sp.get("chat") || undefined));
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Erro ao ler a observabilidade no ClickHouse" },
      { status: 500 },
    );
  }
}
