import { DEFAULT_POOL, isRoutingModel, ROUTING_MODELS, strategyById } from "@/core/routing/catalog";
import { credits, listEndpoints, runRoute } from "@/core/routing/openrouter";

// Provedores de um modelo (preço, latência, tokens/s, uptime) + saldo da conta. Nunca devolve a chave.
export async function GET(req: Request) {
  const model = new URL(req.url).searchParams.get("model");
  if (!isRoutingModel(model)) return Response.json({ error: "modelo inválido" }, { status: 400 });
  try {
    const [board, credit] = await Promise.all([listEndpoints(model), credits()]);
    return Response.json({ ...board, credits: credit });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}

// Um pedido roteado: { strategy, model, pool, prompt }. O corpo é montado aqui, a partir do catálogo,
// para a tela não conseguir mandar qualquer coisa (ex.: um modelo caro) para a conta.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { strategy?: string; model?: string; pool?: string[]; prompt?: string };
  const strategy = strategyById(body.strategy);
  if (!strategy) return Response.json({ error: "estratégia inválida" }, { status: 400 });
  const model = isRoutingModel(body.model) ? body.model : ROUTING_MODELS[0].id;
  const pool = (body.pool ?? []).filter(isRoutingModel);
  const prompt = body.prompt?.trim().slice(0, 2000);
  if (!prompt) return Response.json({ error: "Escreva um prompt" }, { status: 400 });

  const run = await runRoute(
    {
      ...strategy.build({ model, pool: pool.length ? pool : DEFAULT_POOL }),
      messages: [{ role: "user", content: prompt }],
      // Resposta curta e sem raciocínio: o que se compara aqui é o roteamento, não o modelo pensando.
      max_tokens: 300,
      reasoning: { enabled: false },
    },
    req.signal,
  );
  return Response.json({ strategy: strategy.id, ...run });
}
