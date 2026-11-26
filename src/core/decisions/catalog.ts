// Motores de decisão comparados em /decisoes (sem código de servidor: a tela usa isto).

export type DecisionEngineId = "laya" | "kev" | "jev" | "llm";

export type DecisionEngineInfo = {
  id: DecisionEngineId;
  label: string;
  /** Uma letra para o avatar da raia. */
  mark: string;
  kind: "decisão" | "LLM";
  where: string;
  license: string;
  blurb: string;
  /** Chamadas simultâneas na corrida (modelos locais atendem em fila; o LLM grátis tem limite por minuto). */
  concurrency: number;
  link: string;
};

export const DECISION_ENGINES: DecisionEngineInfo[] = [
  {
    id: "laya",
    label: "Laya",
    mark: "L",
    kind: "decisão",
    where: "local",
    license: "Apache-2.0",
    blurb: "Encoder multilíngue (mmBERT) treinado para decisões tipadas. Português vai para o checkpoint multilíngue.",
    // Uma por vez: o servidor processa em fila, e chamadas simultâneas só somariam espera ao tempo de cada decisão.
    concurrency: 1,
    link: "https://github.com/NandhaKishorM/laya",
  },
  {
    id: "kev",
    label: "Kev 0.8B",
    mark: "K",
    kind: "decisão",
    where: "local",
    license: "Apache-2.0",
    blurb: "Qwen3.5-0.8B com um adaptador e uma \"cabeça\" de decisão, no estilo do Jev. Roda com MLX no Mac.",
    concurrency: 1,
    link: "https://github.com/jaredpalmer/kev",
  },
  {
    id: "jev",
    label: "Jev",
    mark: "J",
    kind: "decisão",
    where: "nuvem",
    license: "fechado",
    blurb: "O modelo da TypeSafe que criou a categoria. Só por API (TypeSafe, OpenRouter ou OpenCode).",
    concurrency: 4,
    link: "https://docs.typesafe.ai",
  },
  {
    id: "llm",
    label: "LLM",
    mark: "G",
    kind: "LLM",
    where: "nuvem",
    license: "modelo do topo",
    blurb: "O modelo de chat escolhido no topo, respondendo as mesmas perguntas com saída estruturada (AI SDK).",
    concurrency: 2,
    link: "https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data",
  },
];

export const isDecisionEngine = (v: unknown): v is DecisionEngineId =>
  DECISION_ENGINES.some((e) => e.id === v);

/** Abaixo disso a resposta vai para revisão humana (regra do lab, igual para todos os motores). */
export const REVIEW_THRESHOLD = 0.6;
