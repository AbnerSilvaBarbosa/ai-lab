import { getRunDetail } from "@/core/observability/store";

// Detalhe de um run: passos (chamadas ao modelo) e ferramentas, para a linha do tempo.
export async function GET(_req: Request, { params }: { params: Promise<{ callId: string }> }) {
  const { callId } = await params;
  try {
    const detail = await getRunDetail(callId);
    return detail ? Response.json(detail) : Response.json({ error: "Run não encontrado" }, { status: 404 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Erro no ClickHouse" }, { status: 500 });
  }
}
