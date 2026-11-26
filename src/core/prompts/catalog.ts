// Catálogo dos registros de prompt (sem código de servidor: a tela de prompts usa isto).
// Cada um tem uma implementação em src/core/prompts/stores/<id>.ts com a mesma interface.

export type PromptStoreId = "clickhouse" | "langfuse" | "promptlayer" | "braintrust";

export type PromptStoreInfo = {
  id: PromptStoreId;
  label: string;
  /** Onde roda: no nosso banco, local via Docker, ou só na nuvem (precisa de conta). */
  where: "banco próprio" | "local (Docker)" | "nuvem";
  /** Uma frase sobre o jeito de cada um. */
  blurb: string;
  /** Variáveis de ambiente necessárias (para a tela avisar o que falta). */
  env: string[];
  /** Onde abrir a interface da própria ferramenta. */
  consoleUrl?: string;
  docsUrl: string;
  /** Como entrar (só para o que roda local): credenciais de desenvolvimento e atalhos. */
  access?: {
    fields: { label: string; value: string }[];
    links: { label: string; href: string }[];
    hint?: string;
  };
};

/** Link do ClickHouse Play já logado e rodando a consulta (o Play lê a consulta do #hash em base64 UTF-8). */
function playLink(sql: string) {
  const bytes = new TextEncoder().encode(sql);
  const b64 = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
  return `http://localhost:8123/play?user=ai_obs&password=ai_obs&run=1#${b64}`;
}

const SQL_VERSIONS = `SELECT prompt_id, version, note, created_at, template
FROM ai_obs.prompt_versions
ORDER BY prompt_id, version DESC`;

const SQL_PRODUCTION = `-- Versão em produção de cada prompt (vale o movimento mais recente do rótulo)
SELECT prompt_id, argMax(version, updated_at) AS em_producao, max(updated_at) AS desde
FROM ai_obs.prompt_labels
WHERE label = 'production'
GROUP BY prompt_id`;

export const PROMPT_STORES: PromptStoreInfo[] = [
  {
    id: "clickhouse",
    label: "ClickHouse (nosso)",
    where: "banco próprio",
    blurb: "Feito à mão: duas tabelas (versões e rótulos). Controle total, zero dependência, mas sem interface própria além desta tela.",
    env: [],
    consoleUrl: playLink(SQL_VERSIONS),
    docsUrl: "https://clickhouse.com/docs",
    access: {
      fields: [
        { label: "Usuário", value: "ai_obs" },
        { label: "Senha", value: "ai_obs" },
        { label: "Tabelas", value: "ai_obs.prompt_versions, ai_obs.prompt_labels" },
      ],
      links: [
        { label: "ver versões", href: playLink(SQL_VERSIONS) },
        { label: "ver produção", href: playLink(SQL_PRODUCTION) },
      ],
      hint: "Abre o ClickHouse Play (SQL no navegador) já logado e rodando a consulta. Usuário e senha ficam no canto superior direito.",
    },
  },
  {
    id: "langfuse",
    label: "Langfuse",
    where: "local (Docker)",
    blurb: "Open source, roda na sua máquina. Versões + rótulos (production, latest), editor e playground próprios, e liga prompt ↔ trace.",
    env: ["LANGFUSE_BASE_URL", "LANGFUSE_PUBLIC_KEY", "LANGFUSE_SECRET_KEY"],
    consoleUrl: "http://localhost:3100/project/ai-lab/prompts",
    docsUrl: "https://langfuse.com/docs/prompt-management/overview",
    access: {
      fields: [
        { label: "Email", value: "admin@ai-lab.local" },
        { label: "Senha", value: "ai-lab-local" },
      ],
      links: [{ label: "abrir os prompts", href: "http://localhost:3100/project/ai-lab/prompts" }],
      hint: "Faça login e vá em Prompts (projeto AI Lab). Não abriu? Suba com: docker compose -f langfuse/docker-compose.yml up -d",
    },
  },
  {
    id: "promptlayer",
    label: "PromptLayer",
    where: "nuvem",
    blurb: "SaaS focado em quem não programa: Prompt Registry com release labels, playground, avaliações e histórico de requisições.",
    env: ["PROMPTLAYER_API_KEY"],
    consoleUrl: "https://dashboard.promptlayer.com",
    docsUrl: "https://docs.promptlayer.com/features/prompt-registry/overview",
  },
  {
    id: "braintrust",
    label: "Braintrust",
    where: "nuvem",
    blurb: "SaaS focado em avaliação (evals): prompts versionados por projeto, ambientes (production) e experimentos comparando versões.",
    env: ["BRAINTRUST_API_KEY"],
    consoleUrl: "https://www.braintrust.dev/app",
    docsUrl: "https://docs.braintrust.dev/evaluate/prompts/versions",
  },
];

export const DEFAULT_PROMPT_STORE: PromptStoreId = "clickhouse";

export function isPromptStoreId(v: unknown): v is PromptStoreId {
  return PROMPT_STORES.some((s) => s.id === v);
}
