import { engineStatus } from "@/engines/decide";

// Quais motores estão no ar (Laya e Kev locais) ou configurados (Jev, LLM). Nunca devolve chaves.
export async function GET(req: Request) {
  return Response.json(await engineStatus(new URL(req.url).searchParams.get("model") ?? undefined));
}
