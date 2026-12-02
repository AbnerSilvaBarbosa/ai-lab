import "server-only";

/*
 * Fallback de modelos no OpenRouter (`models: [...]`).
 *
 * O chat pede o modelo escolhido; se ele falhar (limite de uso 429, fora do ar, contexto, moderação),
 * o próprio OpenRouter tenta o próximo da lista, no mesmo pedido. Só modelos `:free` entram na lista:
 * cair de um modelo grátis para um pago seria cobrado no preço do pago.
 *
 * Dois limites que a API impõe (testados em 01/12/2026):
 *  - no máximo 3 modelos na lista (400: "'models' array must have 3 items or fewer");
 *  - um id que não existe derruba o pedido inteiro (400: "... is not a valid model ID").
 * Por isso a lista é conferida contra o catálogo do OpenRouter antes de ir.
 */

/** Ordem de preferência dos reservas: os que mais acertaram no bench (README, "Modelos"). */
export const FALLBACK_ORDER = [
  "nvidia/nemotron-3.5-super-vl:free",
  "baidu/ernie-5.5-flash-preview:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "google/gemma-4-31b-it:free",
];

const MAX_MODELS = 3;
const CATALOG_TTL = 60 * 60 * 1000;

let cache: { at: number; ids: Set<string> } | undefined;

/** Ids do catálogo público do OpenRouter (sem chave), guardados por 1 h. */
async function catalog(): Promise<Set<string> | null> {
  if (cache && Date.now() - cache.at < CATALOG_TTL) return cache.ids;
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(String(res.status));
    const { data } = (await res.json()) as { data: { id: string }[] };
    cache = { at: Date.now(), ids: new Set(data.map((m) => m.id)) };
    return cache.ids;
  } catch (e) {
    console.warn("[fallback] catálogo do OpenRouter indisponível:", e instanceof Error ? e.message : e);
    // Melhor um catálogo velho do que nenhum; sem nenhum, vai só o modelo pedido.
    return cache?.ids ?? null;
  }
}

/**
 * Lista que vai em `models`, começando pelo modelo pedido. Se o pedido saiu do catálogo,
 * a lista começa no primeiro reserva válido. Devolve só o modelo pedido quando o fallback
 * está desligado (`OPENROUTER_FALLBACK=0`), quando é um roteador (`openrouter/free` já cai
 * entre os grátis sozinho) ou quando o catálogo não respondeu.
 */
export async function fallbackChain(requested: string): Promise<string[]> {
  if (process.env.OPENROUTER_FALLBACK === "0" || requested.startsWith("openrouter/")) return [requested];
  const ids = await catalog();
  if (!ids) return [requested];
  const chain = [requested, ...FALLBACK_ORDER].filter((id, i, all) => all.indexOf(id) === i && ids.has(id)).slice(0, MAX_MODELS);
  if (!ids.has(requested)) console.warn(`[fallback] "${requested}" não está mais no catálogo do OpenRouter; usando ${chain[0] ?? requested}`);
  return chain.length ? chain : [requested];
}
