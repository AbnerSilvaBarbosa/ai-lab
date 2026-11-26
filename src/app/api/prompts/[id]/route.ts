import { createVersion, getOverview, isPromptId, resolveStoreId } from "@/core/prompts/registry";

type Ctx = { params: Promise<{ id: string }> };

const bad = (error: string, status = 400) => Response.json({ error }, { status });

// Versões do prompt, qual está em produção e as métricas de cada uma. ?store=clickhouse|langfuse|...
export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!isPromptId(id)) return bad("Prompt desconhecido", 404);
  return Response.json(await getOverview(id, resolveStoreId(new URL(req.url).searchParams.get("store"))));
}

// Salva a próxima versão (imutável). Corpo: { template, note, store }.
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!isPromptId(id)) return bad("Prompt desconhecido", 404);
  const { template, note, store } = (await req.json()) as { template?: unknown; note?: unknown; store?: unknown };
  if (typeof template !== "string" || !template.trim()) return bad("O prompt está vazio");
  if (typeof note !== "string" || !note.trim()) return bad("Escreva uma nota dizendo o que mudou");
  try {
    return Response.json(await createVersion(id, resolveStoreId(store), template.slice(0, 50_000), note.trim().slice(0, 300)));
  } catch (error) {
    return bad(error instanceof Error ? error.message : "Erro ao salvar", 500);
  }
}
