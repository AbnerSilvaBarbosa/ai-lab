/** Uma versão salva de um prompt. Imutável: editar = salvar a próxima. */
export type PromptVersion = {
  prompt_id: string;
  version: number;
  template: string;
  note: string;
  /** Algumas ferramentas não informam a data da versão. */
  created_at: number | null;
};

/** Métricas das execuções feitas com uma versão (vêm de ai_obs.runs). */
export type VersionStats = {
  version: number;
  runs: number;
  sandbox_runs: number;
  errors: number;
  avg_tokens: number | null;
  avg_ms: number | null;
  cost_usd: number;
};

export type PromptOverview = {
  promptId: string;
  label: string;
  /** Registro em uso (clickhouse, langfuse...). */
  store: string;
  /** Link para ver o prompt na ferramenta (quando ela tem interface). */
  consoleLink?: string;
  /** O que falta configurar no .env.local para usar este registro. */
  missingConfig: string[];
  /** Erro ao falar com o registro (ex.: Langfuse fora do ar). */
  error?: string;
  /** Versão com o rótulo "production" (a que o chat usa). */
  production: number | null;
  versions: (PromptVersion & { stats?: VersionStats })[];
  /** Métricas dos rascunhos testados no sandbox (versão 0). */
  draftStats?: VersionStats;
  variables: Record<string, string>;
  /** false = registro indisponível; a tela mostra só a versão do código. */
  persisted: boolean;
};

/** De onde veio o texto que o modelo recebeu. */
export type ResolvedPrompt = { text: string; version: number | null };
