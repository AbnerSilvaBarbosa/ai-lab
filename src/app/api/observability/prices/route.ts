import { getPrices } from "@/core/observability/pricing";

// Preços por token dos modelos pagos (API pública do OpenRouter), para "quanto custaria".
export async function GET(req: Request) {
  void req; // lê o request: a rota roda a cada pedido (o cache de 1h fica em memória)
  try {
    return Response.json(await getPrices());
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Erro ao buscar preços" }, { status: 502 });
  }
}
