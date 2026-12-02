/*
 * Roteamento do OpenRouter (tela /roteamento).
 *
 * Dois níveis de escolha:
 *  1. PROVEDOR: o mesmo modelo é servido por vários provedores (DeepInfra, Together, CoreWeave...),
 *     com preço, latência e velocidade diferentes. O objeto `provider` decide qual atende.
 *  2. MODELO: com `models: [...]` (ou um roteador como `openrouter/auto`) o OpenRouter também escolhe o modelo.
 *     `sort.partition: "none"` junta os provedores de TODOS os modelos da lista antes de ordenar.
 *
 * Testado em 01/12/2026. Docs: https://openrouter.ai/docs/guides/routing/provider-selection
 */

/** Modelos baratos, com vários provedores e suporte a ferramentas. Os preços vêm ao vivo do OpenRouter (tabela de provedores). */
export const ROUTING_MODELS = [
  { id: "nvidia/nemotron-3.5-super-vl", label: "Nemotron 3.5 Super VL", free: true },
  { id: "google/gemma-4-31b-it", label: "Gemma 4 31B", free: true },
  { id: "deepseek/deepseek-v4.1-flash", label: "DeepSeek V4.1 Flash", free: false },
  { id: "anthropic/claude-haiku-5.5", label: "Claude Haiku 5.5", free: false },
] as const;

export type RoutingModelId = (typeof ROUTING_MODELS)[number]["id"];

export const DEFAULT_POOL: RoutingModelId[] = ["nvidia/nemotron-3.5-super-vl", "google/gemma-4-31b-it", "deepseek/deepseek-v4.1-flash"];

export const isRoutingModel = (id: unknown): id is RoutingModelId => ROUTING_MODELS.some((m) => m.id === id);

export type StrategyGroup = "provider" | "model";

export type Strategy = {
  id: string;
  group: StrategyGroup;
  label: string;
  /** Uma linha: o que o OpenRouter faz com esse pedido */
  how: string;
  /** Atalho equivalente, quando existe */
  shortcut?: string;
  /** Gratuito: não gasta crédito (mas tem limite de 20/min e 50 ou 1000/dia) */
  free?: boolean;
  /** Só faz sentido se o modelo tiver variante `:free` */
  needsFree?: boolean;
  /** Monta só a parte de roteamento do corpo do pedido */
  build: (ctx: { model: RoutingModelId; pool: RoutingModelId[] }) => Record<string, unknown>;
};

const byAll = (by: "price" | "throughput" | "latency") => ({ sort: { by, partition: "none" } });

export const STRATEGIES: Strategy[] = [
  // ── Nível 1: um modelo, vários provedores ─────────────────────────────────────────
  {
    id: "default",
    group: "provider",
    label: "Padrão",
    how: "Balanceamento do OpenRouter: sorteia entre os provedores bons, pesando preço, velocidade, erros e cache.",
    build: ({ model }) => ({ model }),
  },
  {
    id: "price",
    group: "provider",
    label: "Mais barato",
    how: "Ordena os provedores pelo preço e tenta o mais barato primeiro.",
    shortcut: ":floor",
    build: ({ model }) => ({ model, provider: { sort: "price" } }),
  },
  {
    id: "throughput",
    group: "provider",
    label: "Mais tokens/s",
    how: "Ordena pela velocidade de geração (tokens por segundo) medida nos últimos minutos.",
    shortcut: ":nitro",
    build: ({ model }) => ({ model, provider: { sort: "throughput" } }),
  },
  {
    id: "latency",
    group: "provider",
    label: "Menor latência",
    how: "Ordena pelo tempo até o primeiro token.",
    build: ({ model }) => ({ model, provider: { sort: "latency" } }),
  },
  {
    id: "balanced",
    group: "provider",
    label: "Barato, mas rápido",
    how: "O mais barato entre os que respondem em até 2 s (p90) e geram 50+ tokens/s. Os lentos vão para o fim da fila, não saem dela.",
    build: ({ model }) => ({
      model,
      provider: { sort: "price", preferred_max_latency: { p90: 2 }, preferred_min_throughput: { p50: 50 } },
    }),
  },
  {
    id: "free",
    group: "provider",
    label: "Grátis",
    how: "A variante :free é outra entrada no catálogo, com seus próprios provedores (normalmente um só) e limite de uso.",
    free: true,
    needsFree: true,
    build: ({ model }) => ({ model: `${model}:free` }),
  },

  // ── Nível 2: vários modelos ───────────────────────────────────────────────────────
  {
    id: "fallback",
    group: "model",
    label: "Fallback em ordem",
    how: "Tenta o 1º modelo; se ele falhar (fora do ar, limite, contexto, moderação), passa para o próximo.",
    build: ({ pool }) => ({ models: pool }),
  },
  {
    id: "multi-price",
    group: "model",
    label: "Mais barato entre os modelos",
    how: "Junta os provedores de todos os modelos (partition: none) e pega o mais barato.",
    build: ({ pool }) => ({ models: pool, provider: byAll("price") }),
  },
  {
    id: "multi-throughput",
    group: "model",
    label: "Mais rápido entre os modelos",
    how: "Junta todos os provedores de todos os modelos e pega o de mais tokens/s.",
    build: ({ pool }) => ({ models: pool, provider: byAll("throughput") }),
  },
  {
    id: "multi-latency",
    group: "model",
    label: "Menor latência entre os modelos",
    how: "Junta todos e pega o que começa a responder primeiro.",
    build: ({ pool }) => ({ models: pool, provider: byAll("latency") }),
  },
  {
    id: "auto",
    group: "model",
    label: "Auto Router",
    how: "Um classificador (o Jev, por baixo) lê o pedido e escolhe o modelo entre os permitidos, pesando qualidade, preço e cache. cost_tier: low mantém a escolha nos baratos.",
    // Sem `cost_tier`, uma pergunta "de explicar" sobe de nível e nenhum dos modelos baratos é aceito (404).
    build: ({ pool }) => ({ model: "openrouter/auto", plugins: [{ id: "auto-router", allowed_models: pool, cost_tier: "low" }] }),
  },
  {
    id: "free-router",
    group: "model",
    label: "Roteador grátis",
    how: "Sorteia entre os modelos gratuitos que suportam o pedido. Não dá para escolher qual.",
    free: true,
    build: () => ({ model: "openrouter/free" }),
  },
];

export const strategyById = (id: unknown) => STRATEGIES.find((s) => s.id === id);

export const DEFAULT_PROMPT =
  "Explique em 3 frases curtas, para um aluno iniciante, o que é uma chave primária em banco de dados.";
