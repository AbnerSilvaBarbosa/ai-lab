import { storesStatus } from "@/core/prompts/stores";

// Quais registros de prompt estão prontos e o que falta configurar (só nomes de variáveis, nunca valores).
export async function GET(req: Request) {
  void req; // lê o request: rota dinâmica (o .env pode mudar)
  return Response.json(storesStatus());
}
