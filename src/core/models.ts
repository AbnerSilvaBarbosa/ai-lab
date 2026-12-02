// Modelos GRATUITOS do OpenRouter com suporte a tool calling (levantados em 25/nov/2026).
// Lista atual: https://openrouter.ai/models?max_price=0&supported_parameters=tools
// Modelos free têm limite de requisições por minuto/dia e mudam com frequência
// (o Ling 3.2 Flash free saiu do catálogo em 01/12/2026). Se o escolhido falhar, o chat cai
// para outro grátis: veja src/core/fallback.ts.
export const MODELS = [
  { id: "nvidia/nemotron-3.5-super-vl:free", label: "Nemotron 3.5 Super VL (free, padrão)" },
  { id: "nvidia/nemotron-3-ultra-550b-a55b:free", label: "Nemotron 3 Ultra 550B (free)" },
  { id: "google/gemma-4-31b-it:free", label: "Gemma 4 31B (free)" },
  { id: "baidu/ernie-5.5-flash-preview:free", label: "ERNIE 5.5 Flash preview (free)" },
  { id: "openrouter/free", label: "OpenRouter Free (roteador automático)" },
] as const;

export const DEFAULT_MODEL: string = MODELS[0].id;

export function resolveModel(requested: unknown): string {
  if (typeof requested === "string" && MODELS.some((m) => m.id === requested)) {
    return requested;
  }
  return process.env.OPENROUTER_MODEL || DEFAULT_MODEL;
}
