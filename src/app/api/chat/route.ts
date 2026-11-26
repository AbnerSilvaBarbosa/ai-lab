import type { UIMessage } from "ai";
import { getScenario } from "@/core/scenarios";
import { resolveModel } from "@/core/models";
import { resolvePrompt, resolveStoreId } from "@/core/prompts/registry";
import { resolveEngine } from "@/engines";

export const maxDuration = 120;

type Body = {
  /** Id da conversa (o useChat manda sozinho). */
  id?: string;
  messages: UIMessage[];
  /** "analyst" (assistant-ui) | "ui-driver" (ui-sdk) */
  scenario?: string;
  /** "ai-sdk" | "langchain" | ...  (fallback: AI_ENGINE do .env) */
  engine?: string;
  model?: string;
  context?: string;
  /** Sandbox de prompts: testar uma versão salva... */
  promptVersion?: number;
  /** ...ou um rascunho ainda não salvo. Sem os dois, vale a versão de produção. */
  promptTemplate?: string;
  source?: "chat" | "sandbox";
  /** Registro de prompts escolhido na tela de prompts (clickhouse | langfuse | ...). */
  promptStore?: string;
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
  const scenario = getScenario(body.scenario);
  const promptStore = resolveStoreId(body.promptStore);
  const prompt = await resolvePrompt(scenario, {
    store: promptStore,
    version: Number.isInteger(body.promptVersion) ? body.promptVersion : undefined,
    template: typeof body.promptTemplate === "string" && body.promptTemplate.trim() ? body.promptTemplate.slice(0, 50_000) : undefined,
  });

  const response = await engine.handle({
    messages: body.messages,
    scenario,
    instructions: prompt.text,
    model: resolveModel(body.model),
    context: typeof body.context === "string" ? body.context.slice(0, 4000) : undefined,
    signal: req.signal,
    trace: { ...traceOf(body), promptVersion: prompt.version, promptStore, source: body.source === "sandbox" ? "sandbox" : "chat" },
  });
  response.headers.set("x-ai-engine", engine.id);
  response.headers.set("x-prompt-version", `${promptStore}:${prompt.version ?? "code"}`);
  return response;
}

/** Conversa, turno e último pedido: só para agrupar na tela de observabilidade. */
function traceOf(body: Body) {
  const msgs = body.messages ?? [];
  const users = msgs.filter((m) => m.role === "user");
  const lastUser = users.at(-1);
  const prompt = (lastUser?.parts ?? [])
    .map((p) => (p.type === "text" ? p.text : ""))
    .join(" ")
    .trim();
  return {
    chatId: typeof body.id === "string" && body.id ? body.id.slice(0, 64) : "sem-id",
    turn: users.length,
    // Última mensagem do assistente = o front devolveu o resultado de uma ferramenta do navegador.
    kind: msgs.at(-1)?.role === "user" ? ("user" as const) : ("tool-result" as const),
    prompt: prompt.slice(0, 1000),
  };
}
