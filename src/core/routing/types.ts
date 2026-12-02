/** Um provedor que serve o modelo (GET /models/{id}/endpoints), já em unidades legíveis. */
export type ProviderEndpoint = {
  provider: string;
  /** Slug usado em `provider.order` / `only` / `ignore`, ex.: "deepinfra/fp4" */
  tag: string;
  quantization: string | null;
  contextLength: number | null;
  /** US$ por milhão de tokens */
  inPerM: number;
  outPerM: number;
  /** ms até o primeiro token (mediana e p90 dos últimos 30 min) */
  latencyP50: number | null;
  latencyP90: number | null;
  /** tokens/s (mediana dos últimos 30 min) */
  throughputP50: number | null;
  /** % no ar nos últimos 30 min */
  uptime: number | null;
  tools: boolean;
};

export type CreditInfo = { total: number; used: number; remaining: number };

/** Resultado de um pedido roteado, medido no servidor. */
export type RouteRun = {
  ok: boolean;
  /** Tempo total, do envio ao último byte */
  ms: number;
  /** Tempo até o primeiro token (texto ou raciocínio) */
  ttftMs?: number;
  tokensPerSec?: number;
  /** Quem atendeu de fato */
  provider?: string;
  model?: string;
  generationId?: string;
  text: string;
  finishReason?: string;
  usage?: { input: number; output: number; reasoning: number };
  /** Custo real cobrado (US$), vindo de `usage.cost` */
  cost?: number;
  /** Por que esse provedor (cabeçalho X-OpenRouter-Metadata). Candidatos na ordem que o OpenRouter considerou. */
  routing?: {
    strategy?: string;
    summary?: string;
    region?: string;
    attempt?: number;
    total?: number;
    available?: number;
    candidates: Array<{ provider: string; model: string; selected?: boolean }>;
  };
  /** O corpo exato que foi para o OpenRouter (sem as mensagens longas cortadas) */
  request: Record<string, unknown>;
  error?: string;
};
