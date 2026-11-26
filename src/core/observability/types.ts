/*
 * Registros de observabilidade, neutros (sem framework de IA).
 * O engine do AI SDK preenche isso pela telemetria; um engine LangChain/Mastra
 * pode preencher o mesmo formato e a tela de observabilidade continua igual.
 */

/** Quem é a chamada: vem da rota (corpo do useChat), não do modelo. */
export type TraceMeta = {
  chatId: string;
  /** Nº da mensagem da pessoa na conversa (1, 2, 3...). */
  turn: number;
  /** "user": a pessoa pediu algo. "tool-result": o front devolveu o resultado de uma ferramenta do navegador. */
  kind: "user" | "tool-result";
  engine: string;
  scenario: string;
  /** Versão do prompt usada (0 = rascunho do sandbox; null = texto do código, banco fora do ar). */
  promptVersion: number | null;
  /** Registro de onde veio o prompt (clickhouse, langfuse, ...). */
  promptStore: string;
  /** "chat" (os experimentos) ou "sandbox" (tela de prompts). */
  source: "chat" | "sandbox";
  /** Último pedido da pessoa (cortado), para achar o run na lista. */
  prompt: string;
};

export type RunStatus = "ok" | "error" | "aborted";

export type RunRecord = {
  call_id: string;
  chat_id: string;
  turn: number;
  kind: string;
  engine: string;
  scenario: string;
  prompt_version: number | null;
  prompt_store: string;
  source: string;
  provider: string;
  model: string;
  started_at: number;
  ended_at: number;
  duration_ms: number;
  ttft_ms: number | null;
  status: RunStatus;
  error: string;
  finish_reason: string;
  steps: number;
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  cached_tokens: number;
  total_tokens: number;
  cost_usd: number;
  tools: string[];
  prompt: string;
  output: string;
};

export type StepRecord = {
  call_id: string;
  step: number;
  model: string;
  started_at: number;
  duration_ms: number;
  response_ms: number;
  ttft_ms: number | null;
  output_tps: number | null;
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  cached_tokens: number;
  cost_usd: number;
  finish_reason: string;
  tool_calls: string[];
  text: string;
};

export type ToolStatus = "ok" | "error" | "client";

export type ToolRecord = {
  call_id: string;
  step: number;
  tool_call_id: string;
  tool_name: string;
  started_at: number;
  duration_ms: number | null;
  status: ToolStatus;
  input: string;
  output: string;
  error: string;
};

/* ------------------------------------------------------------ Respostas da API */

export type ObsRange = "1h" | "24h" | "7d" | "all";

export type ObsSummary = {
  runs: number;
  chats: number;
  errors: number;
  input_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  cached_tokens: number;
  total_tokens: number;
  cost_usd: number;
  p50_ms: number;
  p95_ms: number;
  avg_ttft_ms: number | null;
  tool_calls: number;
};

export type ObsByModel = {
  model: string;
  runs: number;
  input_tokens: number;
  output_tokens: number;
  cached_tokens: number;
  cost_usd: number;
  p50_ms: number;
  avg_tps: number | null;
};

export type ObsByTool = {
  tool_name: string;
  calls: number;
  errors: number;
  client: number;
  avg_ms: number | null;
  p95_ms: number | null;
};

export type ObsPoint = { ts: number; input_tokens: number; output_tokens: number; runs: number };

export type ObsOverview = {
  range: ObsRange;
  bucketMs: number;
  summary: ObsSummary;
  byModel: ObsByModel[];
  byTool: ObsByTool[];
  series: ObsPoint[];
  runs: RunRecord[];
};

export type ObsRunDetail = { run: RunRecord; steps: StepRecord[]; tools: ToolRecord[] };

/** Preço por token (USD), vindo da API pública de modelos do OpenRouter. */
export type ModelPrice = { id: string; name: string; prompt: number; completion: number; cacheRead: number | null };
