/*
 * Bancada de frameworks: AI SDK (linha de base) × Mastra × LangChain.
 * Tipos neutros (sem framework). Cada framework implementa `BenchImpl` em src/engines/<id>/bench.
 */

export const FRAMEWORKS = ["ai-sdk", "mastra", "langchain"] as const;
export type Framework = (typeof FRAMEWORKS)[number];

export type Usage = { input: number; output: number };

export type L1Event = { type: "text"; text: string } | { type: "usage"; usage: Usage };

export type L2Result = { data: unknown; usage: Usage; attempts: number };

export type L3Result = { text: string; usage: Usage; tools: string[]; steps: number };

/* ------------------------------------------------------------------ níveis 4 a 10 */

type Sig = { signal?: AbortSignal };

/** Nível 4: UM turno de conversa. O executor monta as sessões (uma thread por sessão, o mesmo userId em todas).
 *  A implementação não pode guardar estado em memória entre turnos: histórico e perfil vêm do Postgres. */
export type L4Args = { model: string; userId: string; threadId: string; message: string } & Sig;
/** Uma mensagem como o modelo a recebeu (tool calls viram "→ nome", resultados "← nome"). */
export type ContextMsg = { role: string; text: string };
/** O que entrou no contexto do modelo NESTE turno, além da pergunta: o perfil e a janela do histórico. */
export type L4Context = { profile: string; window: ContextMsg[] };
export type L4Result = { text: string; usage: Usage; context?: L4Context };

/** Nível 5: documento da base de conhecimento (políticas internas e FAQ). */
export type RagDoc = { id: string; title: string; text: string };
export type L5IngestResult = { chunks: number; skipped: boolean };
/** `retrieved` = ids dos documentos dos trechos recuperados (para medir a busca separada da resposta). */
export type L5Result = { text: string; usage: Usage; retrieved: string[]; chunks?: { source: string; text: string }[] };

/** Nível 6: linha recusada na validação. */
export type NfRejected = { id: string; motivo: string };
/** Nível 6: `csv` = CSV final (cabeçalho incluso); `steps` = nomes dos passos executados, na ordem. */
export type L6Result = { csv: string; rejected: NfRejected[]; llmCalls: number; usage: Usage; steps: string[] };

/** Nível 7: sugestão do LLM para uma linha ambígua, à espera de aprovação humana. */
export type NfPending = { id: string; gateway: string; motivo?: string };
export type L7StartResult = { pending: NfPending[]; usage: Usage };
export type NfDecision = { id: string; gateway: string };
export type L7ResumeResult = { csv: string; rejected: NfRejected[]; usage: Usage };

/** Nível 8: briefing de um email de lançamento e o resultado do ciclo gerar → revisar → regerar. */
export type EmailBrief = { produto: string; publico: string; oferta: string; link: string; obrigatorios: string[] };
export type L8Email = { tom: string; texto: string; aprovado: boolean; feedback?: string };
export type L8Result = { emails: L8Email[]; cycles: number; llmCalls: number; usage: Usage };

/** Nível 9: `agents` = subagentes acionados, na ordem. */
export type L9Result = { text: string; usage: Usage; agents: string[]; steps: number };

/** Nível 10: uma execução do agente de stress. `trace` liga os traces do framework no Langfuse. */
export type L10Args = { model: string; runId: string; toolFailRate: number; trace: boolean } & Sig;
export type L10Result = { text: string; usage: Usage; tools: string[] };

/** Mesmo contrato nas três implementações. `model` é o id da bancada (OpenRouter ou "opencode-go/…"); temperatura é sempre 0. */
export interface BenchImpl {
  l1(args: { model: string; prompt: string; signal?: AbortSignal }): AsyncIterable<L1Event>;
  l2(args: { model: string; line: string; signal?: AbortSignal }): Promise<L2Result>;
  l3(args: { model: string; question: string; signal?: AbortSignal }): Promise<L3Result>;
  l4(args: L4Args): Promise<L4Result>;
  /** O perfil (memória de trabalho) gravado para o usuário, como está no Postgres agora. */
  l4Profile(args: { userId: string; threadId: string }): Promise<string | null>;
  l5: {
    /** Indexa a base (chunking + embeddings + vector store). Idempotente: se o mesmo corpus já está indexado, devolve skipped. */
    ingest(args: { docs: RagDoc[]; corpusHash: string; force?: boolean }): Promise<L5IngestResult>;
    ask(args: { model: string; question: string } & Sig): Promise<L5Result>;
  };
  l6(args: { model: string; csv: string } & Sig): Promise<L6Result>;
  l7: {
    /** Roda o pipeline até a pausa e persiste o estado no Postgres com este runId. */
    start(args: { model: string; csv: string; runId: string } & Sig): Promise<L7StartResult>;
    /** Retoma SÓ a partir do Postgres (objetos novos, como depois de um restart) e termina o pipeline. */
    resume(args: { model: string; runId: string; decisions: NfDecision[] } & Sig): Promise<L7ResumeResult>;
  };
  l8(args: { model: string; brief: EmailBrief } & Sig): Promise<L8Result>;
  l9(args: { model: string; question: string } & Sig): Promise<L9Result>;
  l10(args: L10Args): Promise<L10Result>;
}

/** Uma execução medida (o que a tela mostra e soma). */
export type BenchRun = {
  framework: Framework;
  level: number;
  caseId: string;
  ok: boolean;
  /** Por que errou (campo errado, número errado, exceção...). */
  why?: string;
  ms: number;
  ttftMs?: number;
  usage: Usage;
  costUsd: number | null;
  attempts?: number;
  tools?: string[];
  steps?: number;
  /** Métricas próprias do nível (ver LEVEL_METRICS no catálogo). */
  extra?: Record<string, number>;
  /** Linha extra para a lista de execuções (tools, agentes, passos do workflow...). */
  trace?: string;
  /** O que a demonstração do nível mostra (chat, memória, trechos do RAG, pipeline...). */
  detail?: BenchDetail;
  output: string;
  error?: string;
};

/* ------------------------------------------------------------------ demonstração de cada nível */

/** Uma chamada de tool como aconteceu: argumentos, resultado ou erro, tempo e (no nível 9) o especialista. */
export type ToolCallLog = { tool: string; agent?: string; args: unknown; result?: unknown; error?: string; ms: number };

export type MemoryTurn = { user: string; assistant: string; inputTokens: number; context?: L4Context };
export type NfTableRow = Record<string, string>;

/** O que cada nível guarda de uma execução para a tela mostrar do jeito dele. */
export type BenchDetail =
  | { kind: "chat"; prompt: string; answer: string }
  | { kind: "extract"; line: string; got: unknown; expected?: Record<string, unknown>; attempts: number }
  | { kind: "agent"; question: string; calls: ToolCallLog[]; answer: string }
  | { kind: "memory"; sessions: { threadId: string; turns: MemoryTurn[] }[]; profile: string | null; expect: string[][]; reject: string[] }
  | { kind: "rag"; question: string; chunks: { source: string; text: string }[]; retrieved: string[]; expectedSource?: string | null; answer: string }
  | { kind: "pipeline"; input: NfTableRow[]; output: NfTableRow[]; rejected: NfRejected[]; llmIds: string[]; steps: string[]; truth: Record<string, string> }
  | {
      kind: "hitl";
      runId: string;
      pending: NfPending[];
      decisions: NfDecision[];
      output: NfTableRow[];
      rejected: NfRejected[];
      resumeMs: number;
    }
  | { kind: "emails"; brief: EmailBrief; emails: L8Email[]; cycles: number; llmCalls: number }
  | { kind: "supervisor"; question: string; agents: string[]; calls: ToolCallLog[]; answer: string };
