import { nextTokenDistribution } from "@/core/sampling/openrouter";

// Os 20 candidatos ao 1º token da resposta, com a probabilidade de cada um. { prompt }
export async function POST(req: Request) {
  const { prompt } = (await req.json().catch(() => ({}))) as { prompt?: string };
  const text = prompt?.trim().slice(0, 1000);
  if (!text) return Response.json({ error: "Escreva um prompt" }, { status: 400 });
  try {
    return Response.json(await nextTokenDistribution(text, req.signal));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
