/*
 * Decisões tipadas ("System One"): um estado (texto) + perguntas com respostas fechadas.
 * Os tipos seguem o protocolo `POST /v1/systemone` (Jev, Laya, Kev) e servem também para o
 * LLM de referência, que responde as mesmas perguntas com saída estruturada.
 */

export type QuestionType = "choice" | "score" | "noul";

export type DecisionQuestion =
  /** Múltipla escolha: chave da opção -> descrição. */
  | { type: "choice"; instructions: string; criteria: Record<string, string | null>; labels?: Record<string, string> }
  /** Escala ordenada, do menor para o maior. A resposta é o índice do nível. */
  | { type: "score"; instructions: string; criteria: string[] }
  /** Sim/não: a resposta é a probabilidade de "sim". */
  | { type: "noul"; instructions: string };

export type QuestionSet = Record<string, DecisionQuestion>;

export type OptionProb = { key: string; label: string; p: number };

export type DecisionAnswer = {
  type: QuestionType;
  /** Opção escolhida: chave (choice), índice do nível (score) ou "sim"/"nao" (noul). */
  pick: string;
  /** Todas as opções, na ordem da pergunta, com a probabilidade de cada uma. */
  options: OptionProb[];
  /** Probabilidade da opção escolhida. */
  confidence: number;
  /** score: nível esperado (média ponderada), ex.: 1,6 entre 0 e 2. */
  score?: number;
  /** auto = decide sozinho; review = manda para uma pessoa. */
  route: "auto" | "review";
  /** Quem decidiu a rota: o próprio modelo ou a regra do lab (confiança < limite). */
  routeBy: "modelo" | "lab";
};

export type DecisionRun = {
  engine: string;
  model: string;
  ok: boolean;
  error?: string;
  /** Tempo da chamada medido pelo nosso servidor (ida e volta até o motor). */
  ms: number;
  /** Tempo que o próprio motor informou, quando informa. */
  modelMs?: number;
  usage?: { input: number; output: number };
  costUsd?: number;
  answers: Record<string, DecisionAnswer>;
};

export type DecisionItem = {
  id: string;
  curso: string;
  texto: string;
  /** Gabarito: a resposta certa de cada pergunta. */
  gold: Record<string, string>;
  /** Mensagem em que até uma pessoa hesitaria (mais de uma resposta defensável). */
  ambigua?: boolean;
};

export type EngineStatus = {
  id: string;
  online: boolean;
  model: string;
  detail: string;
};
