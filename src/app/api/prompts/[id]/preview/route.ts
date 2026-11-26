import { preview, isPromptId } from "@/core/prompts/registry";

// Texto final que o modelo recebe: o template com as variáveis preenchidas. Corpo: { template }.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isPromptId(id)) return Response.json({ error: "Prompt desconhecido" }, { status: 404 });
  const { template } = (await req.json()) as { template?: unknown };
  if (typeof template !== "string") return Response.json({ error: "template ausente" }, { status: 400 });
  return Response.json({ text: await preview(id, template.slice(0, 50_000)) });
}
