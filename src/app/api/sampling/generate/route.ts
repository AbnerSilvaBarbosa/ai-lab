import { cleanParams, generate } from "@/core/sampling/openrouter";

// Uma resposta com os parâmetros pedidos. { prompt, params }. Os parâmetros são validados aqui
// (só os conhecidos, dentro dos intervalos, e no máximo 400 tokens de saída).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { prompt?: string; params?: unknown };
  const prompt = body.prompt?.trim().slice(0, 2000);
  if (!prompt) return Response.json({ error: "Escreva um prompt" }, { status: 400 });
  const params = cleanParams(body.params);
  return Response.json({ params, ...(await generate(prompt, params, req.signal)) });
}
