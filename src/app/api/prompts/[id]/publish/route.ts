import { isPromptId, publish, resolveStoreId } from "@/core/prompts/registry";

// Publica uma versão (ou faz rollback): move o rótulo "production". Corpo: { version, store }.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isPromptId(id)) return Response.json({ error: "Prompt desconhecido" }, { status: 404 });
  const { version, store } = (await req.json()) as { version?: unknown; store?: unknown };
  if (!Number.isInteger(version) || (version as number) < 1) return Response.json({ error: "Versão inválida" }, { status: 400 });
  try {
    await publish(id, resolveStoreId(store), version as number);
    return Response.json({ ok: true, production: version });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Erro ao publicar" }, { status: 500 });
  }
}
