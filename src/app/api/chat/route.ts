import type { UIMessage } from "ai";
import { getScenario } from "@/core/scenarios";
import { resolveModel } from "@/core/models";
import { resolveEngine } from "@/engines";

export const maxDuration = 120;

type Body = {
  messages: UIMessage[];
  /** "analyst" (assistant-ui) | "ui-driver" (ui-sdk) */
  scenario?: string;
  /** "ai-sdk" | "langchain" | ...  (fallback: AI_ENGINE do .env) */
  engine?: string;
  model?: string;
  context?: string;
};

/**
 * Rota ÚNICA para todos os experimentos. O front diz QUAL cenário e QUAL engine;
 * a rota só monta o pedido e entrega para o engine escolhido.
 */
export async function POST(req: Request) {
  if (!process.env.OPENROUTER_API_KEY) {
    return Response.json({ error: "Defina OPENROUTER_API_KEY no arquivo .env.local" }, { status: 500 });
  }

  // O assistant-ui também manda `system` e `tools` (ferramentas do front); aqui ignoramos.
  const body = (await req.json()) as Body;
  const engine = resolveEngine(body.engine);

  const response = await engine.handle({
    messages: body.messages,
    scenario: getScenario(body.scenario),
    model: resolveModel(body.model),
    context: typeof body.context === "string" ? body.context.slice(0, 4000) : undefined,
    signal: req.signal,
  });
  response.headers.set("x-ai-engine", engine.id);
  return response;
}
