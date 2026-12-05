import type { Framework } from "./types";

/*
 * O que a bancada compara e com quais regras.
 * Regras de justiça: mesmo modelo, temperatura 0, mesmos prompts e mesmas ferramentas nas três.
 */

export const TEMPERATURE = 0;

/** Teto de saída igual nos três. Sem ele, o OpenRouter reserva crédito para o máximo do modelo a cada pedido. */
export const MAX_OUTPUT_TOKENS = 2048;

/**
 * Modelos da bancada. Trocar de modelo = mudar só o id (nível 1).
 * Ids com "opencode-go/" vão para a assinatura do OpenCode Go; os outros, para o OpenRouter (src/core/bench/providers.ts).
 */
export const BENCH_MODELS = [
  { id: "openai/gpt-oss-120b", provider: "openrouter", label: "GPT-OSS 120B (padrão, barato)", note: "US$ 0,03 / 0,19 por milhão" },
  { id: "mistralai/mistral-nemo", provider: "openrouter", label: "Mistral Nemo (o mais barato)", note: "US$ 0,03 / 0,03 por milhão" },
  { id: "anthropic/claude-haiku-5.5", provider: "openrouter", label: "Claude Haiku 5.5", note: "US$ 0,10 / 0,50 por milhão" },
  { id: "openai/gpt-6-luna", provider: "openrouter", label: "GPT-6 Luna", note: "US$ 0,10 / 0,50 por milhão" },
  { id: "google/gemini-3.8-flash", provider: "openrouter", label: "Gemini 3.8 Flash", note: "US$ 0,83 / 4,13 por milhão" },
  { id: "nvidia/nemotron-3.5-super-vl:free", provider: "free", label: "Nemotron 3.5 Super", note: "grátis; passou nos três" },
  { id: "baidu/ernie-5.5-flash-preview:free", provider: "free", label: "ERNIE 5.5 Flash", note: "grátis; às vezes 429" },
  { id: "mock/f0", provider: "mock", label: "Simulado, sem falhas", note: "local; só no nível 10" },
  { id: "mock/f10", provider: "mock", label: "Simulado, 10% de falhas", note: "500/429 injetados; só no nível 10" },
  { id: "mock/f30", provider: "mock", label: "Simulado, 30% de falhas", note: "500/429 injetados; só no nível 10" },
  { id: "opencode-go/deepseek-v4.1-flash", provider: "opencode-go", label: "DeepSeek V4.1 Flash", note: "raciocina; US$ 0,15 / 0,60" },
  { id: "opencode-go/hy4-flash", provider: "opencode-go", label: "Hy4 Flash", note: "o mais barato do Go; US$ 0,07 / 0,28" },
  { id: "opencode-go/glm-5.3-flash", provider: "opencode-go", label: "GLM-5.3 Flash", note: "US$ 0,15 / 0,50" },
  { id: "opencode-go/qwen3.8-flash", provider: "opencode-go", label: "Qwen3.8 Flash", note: "US$ 0,15 / 0,47" },
  { id: "opencode-go/claude-haiku-5-5", provider: "opencode-go", label: "Claude Haiku 5.5", note: "o mesmo do OpenRouter, pela assinatura" },
  { id: "opencode-go/gpt-6-luna", provider: "opencode-go", label: "GPT-6 Luna", note: "o mesmo do OpenRouter, pela assinatura" },
  { id: "opencode-go/kimi-k3.1-pro", provider: "opencode-go", label: "Kimi K3.1 Pro", note: "forte e caro; US$ 2 / 10" },
] as const;

/** Grupos do seletor. "Grátis" também vai pelo OpenRouter, com 20 pedidos/min e falhas 429 frequentes. */
export const PROVIDER_LABEL = {
  "opencode-go": "OpenCode Go (assinatura)",
  free: "Grátis (OpenRouter, 20 pedidos/min)",
  openrouter: "OpenRouter (créditos)",
  mock: "Simulado local (nível 10, sem custo)",
} as const;

export const DEFAULT_BENCH_MODEL = BENCH_MODELS[0].id;

export function resolveBenchModel(v: unknown): string {
  return typeof v === "string" && BENCH_MODELS.some((m) => m.id === v) ? v : DEFAULT_BENCH_MODEL;
}

export const FRAMEWORK_INFO: Record<Framework, { label: string; pkg: string; role: string; dir: string }> = {
  "ai-sdk": { label: "AI SDK", pkg: "ai", role: "linha de base", dir: "src/engines/ai-sdk/bench" },
  mastra: { label: "Mastra", pkg: "@mastra/core", role: "framework de agentes e workflows", dir: "src/engines/mastra/bench" },
  langchain: { label: "LangChain", pkg: "langchain", role: "LangChain v1 + LangGraph", dir: "src/engines/langchain/bench" },
};

/** Pacotes cujas versões exatas aparecem na tela (registre as versões: essas libs mudam rápido). */
export const VERSION_PKGS = [
  "ai",
  "@openrouter/ai-sdk-provider",
  "@ai-sdk/openai-compatible",
  "@mastra/core",
  "langchain",
  "@langchain/core",
  "@langchain/langgraph",
  "@langchain/openrouter",
  "@langchain/openai",
];

export type Level = {
  n: number;
  title: string;
  goal: string;
  tests: string;
  ready: boolean;
  /** Arquivo da implementação, igual nas três pastas (para contar linhas e mostrar o código). */
  file?: string;
};

export const LEVELS: Level[] = [
  {
    n: 1,
    title: "Chat com streaming",
    goal: "Responder em stream e trocar de modelo (Claude, GPT, Gemini) mudando só uma linha.",
    tests: "setup, boilerplate, DX inicial, integração com Next.js",
    ready: true,
    file: "l1-chat.ts",
  },
  {
    n: 2,
    title: "Saída estruturada",
    goal: "Linha de venda em texto livre → JSON validado por schema (cliente, valor, produto, data).",
    tests: "validação com Zod, retry quando o schema falha, taxa de acerto em 50 exemplos",
    ready: true,
    file: "l2-extract.ts",
  },
  {
    n: 3,
    title: "Agent com tools",
    goal: "Responder \"qual o MRR de novembro?\" chamando 3 tools: banco mock, cálculo e formatação.",
    tests: "qualidade do tool calling, tipagem das tools, tratamento de erro de tool",
    ready: true,
    file: "l3-agent.ts",
  },
  {
    n: 4,
    title: "Memória",
    goal: "Conversa que lembra do usuário e do contexto entre sessões, persistida em Postgres.",
    tests: "threads, working memory, histórico longo, controle da janela de contexto",
    ready: true,
    file: "l4-memory.ts",
  },
  {
    n: 5,
    title: "RAG",
    goal: "Perguntas sobre políticas internas e FAQ de produto, com citação da fonte.",
    tests: "chunking, embeddings, vector store, acerto em 30 perguntas com resposta conhecida",
    ready: true,
    file: "l5-rag.ts",
  },
  {
    n: 6,
    title: "Workflow com ramificação",
    goal: "Pipeline de NF: ler CSV, validar, separar Guru e Asaas, LLM só nas linhas ambíguas, CSV final.",
    tests: ".then()/.branch() × grafo, tipagem entre passos, quanto fica determinístico",
    ready: true,
    file: "l6-workflow.ts",
  },
  {
    n: 7,
    title: "Human-in-the-loop",
    goal: "O mesmo pipeline pausando para aprovação; matar o processo na pausa, subir e retomar.",
    tests: "durabilidade (snapshots × checkpointer), retomada após restart e deploy",
    ready: true,
    file: "l7-hitl.ts",
  },
  {
    n: 8,
    title: "Paralelismo e revisão",
    goal: "3 variações de email em paralelo, revisor de tom de voz, regerar se reprovar (até 3 ciclos).",
    tests: ".parallel() × fan-out, loops com limite, custo, estado entre iterações",
    ready: true,
    file: "l8-review.ts",
  },
  {
    n: 9,
    title: "Multi-agente com supervisor",
    goal: "Roteador que delega para financeiro, marketing e suporte, cada um com tools próprias.",
    tests: "roteamento, contexto entre agentes, pergunta que precisa de dois agentes",
    ready: true,
    file: "l9-supervisor.ts",
  },
  {
    n: 10,
    title: "Produção e stress",
    goal: "Falhas injetadas, 100 execuções concorrentes, traces no Langfuse, evals no CI, deploy no Coolify.",
    tests: "idempotência, recuperação, custo, observabilidade, memória e cold start",
    ready: true,
    file: "l10-stress.ts",
  },
];

/** Métricas próprias de cada nível, além de acerto, tempo, tokens e custo. A tela mostra a média por execução. */
export type LevelMetric = { key: string; label: string; fmt: "num" | "ms" | "pct"; better?: "low" | "high" };
export const LEVEL_METRICS: Record<number, LevelMetric[]> = {
  2: [{ key: "retries", label: "Retries / caso", fmt: "num", better: "low" }],
  3: [{ key: "steps", label: "Passos / caso", fmt: "num", better: "low" }],
  4: [
    { key: "turns", label: "Turnos", fmt: "num" },
    { key: "lastInput", label: "Tokens de entrada na última pergunta", fmt: "num", better: "low" },
  ],
  5: [{ key: "hit", label: "Fonte certa recuperada", fmt: "pct", better: "high" }],
  6: [{ key: "llmCalls", label: "Chamadas ao LLM", fmt: "num", better: "low" }],
  7: [
    { key: "pending", label: "Linhas na pausa", fmt: "num" },
    { key: "resumeMs", label: "Tempo da retomada", fmt: "ms", better: "low" },
    { key: "llmAgree", label: "Sugestões do LLM aceitas", fmt: "pct", better: "high" },
  ],
  8: [
    { key: "cycles", label: "Ciclos", fmt: "num", better: "low" },
    { key: "llmCalls", label: "Chamadas ao LLM", fmt: "num", better: "low" },
    { key: "approved", label: "Aprovados pelo revisor", fmt: "num", better: "high" },
  ],
  9: [
    { key: "agents", label: "Agentes acionados", fmt: "num" },
    { key: "agentsOk", label: "Roteou certo", fmt: "pct", better: "high" },
  ],
};

/** Como a tela escolhe quantas execuções: vezes por caso (reps) ou quantos casos (count, 1× cada). */
export const LEVEL_RUN: Record<number, { kind: "reps" } | { kind: "count"; options: number[] }> = {
  1: { kind: "reps" },
  2: { kind: "count", options: [10, 50] },
  3: { kind: "reps" },
  4: { kind: "reps" },
  5: { kind: "count", options: [10, 30] },
  6: { kind: "reps" },
  7: { kind: "reps" },
  8: { kind: "reps" },
  9: { kind: "reps" },
};

/*
 * Notas de DX (1 a 5) escritas ao implementar cada nível nesta bancada, com o que atrapalhou.
 * São opinião de quem escreveu o código: os números da tela é que são medidos.
 */
export const DX: Record<number, Record<Framework, { score: number; note: string }>> = {
  1: {
    "ai-sdk": { score: 5, note: "streamText + textStream e pronto. O provider do OpenRouter é um pacote à parte; trocar de modelo é trocar o id." },
    mastra: { score: 4, note: "O Agent pede id, name e instructions. Modelo por pedido sai do requestContext (um pouco de cerimônia). O roteador entende \"openrouter/…\" sem importar provider. Para o useChat do AI SDK 7, precisa de toAISdkStream({ version: \"v7\" })." },
    langchain: { score: 4, note: "ChatOpenRouter.stream() direto, sem agente. createAgent(\"string\") não entende OpenRouter, então sempre vai a instância. Os tokens chegam só no último pedaço." },
  },
  2: {
    "ai-sdk": { score: 4, note: "Output.object com o schema Zod resolve. Não existe retry de schema: o laço é nosso. O NoObjectGeneratedError traz os tokens gastos na tentativa." },
    mastra: { score: 4, note: "structuredOutput com errorStrategy (strict, warn, fallback) é bom para produção. Também não refaz sozinho, e a exceção não traz os tokens da tentativa que falhou." },
    langchain: { score: 4, note: "withStructuredOutput({ includeRaw }) devolve parsed: null sem lançar e mantém os tokens. Retry automático só no createAgent com toolStrategy, que troca JSON schema por tool calling." },
  },
  3: {
    "ai-sdk": { score: 5, note: "tool() + stopWhen, tipagem direto do Zod. Erro de tool vira tool-error para o modelo sem código nosso. result.text é só o texto do último passo." },
    mastra: { score: 4, note: "createTool exige id. result.text junta o texto de todos os passos: apareceu \"Now format.\" grudado na resposta final. maxSteps é simples." },
    langchain: { score: 3, note: "O createAgent é um grafo: o limite padrão de 25 passos do grafo (cada tool conta) estourou antes do nosso teto. Precisou de recursionLimit + modelCallLimitMiddleware, e ao bater o teto a \"resposta\" vira a mensagem do middleware. Pelo OpenCode Go, GPT e Claude recusaram o histórico: o agente põe name nas mensagens da IA e das tools, e foi preciso um middleware para tirar." },
  },
  4: {
    "ai-sdk": { score: 3, note: "Não tem memória: duas tabelas nossas (histórico por thread, perfil por usuário), janela cortada no SQL a partir de uma mensagem do usuário (para não mandar resultado de tool sem a chamada) e uma tool que grava o perfil. Tudo explícito, tudo à mão." },
    mastra: { score: 5, note: "Memory + PostgresStore com lastMessages e working memory por resource: a tool updateWorkingMemory vem pronta. Pegadinhas: o PostgresStore cria dezenas de tabelas mastra_*, as instruções da working memory pesam (≈2,2 mil tokens de entrada contra ≈620 nos outros) e o result.text junta os passos." },
    langchain: { score: 3, note: "PostgresSaver na thread + PostgresStore do LangGraph para o perfil, cada um com o seu setup(). Janela e perfil no prompt num middleware (wrapModelCall + contextSchema). O runtime.store da tool vem tipado como o BaseStore do core, sem put por namespace. E o middleware que tira os nomes, por causa do Go." },
  },
  5: {
    "ai-sdk": { score: 3, note: "embedMany e o provider OpenAI-compatible resolvem os embeddings; o resto é nosso: chunking, tabela pgvector em SQL, busca por cosseno, transação para não deixar índice pela metade e o prompt com os trechos. Transparente, mas é o que tem mais código de infraestrutura." },
    mastra: { score: 4, note: "MDocument faz o chunking recursivo e o PgVector cria índice, upsert e query sem SQL. O roteador de embeddings aceita { id, url, apiKey, headers }. Não existe \"este corpus já está indexado?\": o hash foi no nome do índice. O createVectorQueryTool deixa o LLM escolher o topK, então ficou de fora para comparar igual." },
    langchain: { score: 4, note: "Splitter, OpenAIEmbeddings com outra baseURL e PGVectorStore que cria a tabela sozinho: o encaixe mais pronto. Conferir se o corpus já está indexado pediu SQL no metadata. O retriever como tool do createAgent deixaria o modelo decidir quando buscar; aqui é busca e depois resposta, igual nos três." },
  },
  6: {
    "ai-sdk": { score: 5, note: "Sem workflow: TypeScript puro, o branch é um if e Promise.all nas linhas ambíguas. O mais curto, mas a ordem dos passos e o que é determinístico ficam por nossa conta, sem nada que desenhe ou registre o fluxo." },
    mastra: { score: 4, note: "createWorkflow + createStep com Zod em cada passo e .branch() (\"classificar\" | \"sem-llm\"): o fluxo fica explícito, mas é o mais verboso. O passo depois do branch recebe a saída indexada pelo id do ramo, com campos opcionais, e o requestContext no passo pediu cast." },
    langchain: { score: 4, note: "StateGraph com Annotation e reducers: um Send por linha ambígua faz o fan-out e os reducers juntam gateway, tokens e chamadas. O nó que lê a config não aceita configurable tipado. Com 429 o ChatOpenAI refaz sozinho e o tempo explode sem aparecer erro." },
  },
  7: {
    "ai-sdk": { score: 3, note: "Sem suspend/resume: a pausa é uma linha nossa (jsonb) e retomar é relê-la. Pequeno e o mais rápido de retomar (≈2 ms), mas versionar o estado, barrar retomada dupla (update … returning) e saber onde parou é tudo nosso." },
    mastra: { score: 5, note: "suspend() com suspendSchema/resumeSchema e PostgresStore: uma Mastra nova + createRun({ runId }) + resume({ step }) continua do snapshot, e a retomada dupla já vem barrada (WORKFLOW_RESUME_ALREADY_CLAIMED). Custo: ≈45 tabelas mastra_* no schema." },
    langchain: { score: 4, note: "interrupt() + PostgresSaver e Command({ resume }) no mesmo thread_id: limpo e durável, um checkpoint por passo. Pegadinha: o nó interrompido roda de novo do começo ao retomar, então o que vem antes do interrupt() precisa ser idempotente." },
  },
  8: {
    "ai-sdk": { score: 5, note: "Promise.all e um while com limite; o estado entre ciclos é um Map nosso. Output.object no revisor, e o NoObjectGeneratedError traz os tokens quando o JSON falha. O mais curto e o mais fácil de ler." },
    mastra: { score: 3, note: "O ciclo é um sub-workflow (.parallel() com um passo por tom + um passo que junta) repetido pelo .dountil(). \"Regerar só os reprovados\" não cabe no .parallel(), que roda todos: cada passo confere se o tom já passou. Muita cerimônia de schema, getInitData() para ler o estado, dois casts e cancelamento manual (run.cancel())." },
    langchain: { score: 4, note: "StateGraph com Send por tom pendente, um nó revisor no fan-in e aresta condicional de volta só com os reprovados; reducers somam ciclos, chamadas e tokens. withStructuredOutput({ includeRaw }) devolve parsed: null sem lançar. Sob rate limit, os retries do ChatOpenAI deixam tudo lento em vez de falhar." },
  },
  9: {
    "ai-sdk": { score: 4, note: "Não tem supervisor pronto: cada especialista é uma tool() cujo execute roda um generateText com as tools dele. Simples e explícito, mas usage e lista de agentes somados à mão." },
    mastra: { score: 4, note: "Supervisor nativo: agents: { ... } vira tools agent-<id> (o .network() está deprecado) e o requestContext vai junto. Mas o result.usage do supervisor não inclui o dos especialistas (vem pelo onDelegationComplete), cada especialista recebe a conversa inteira do pai (1,5 a 2× mais tokens de entrada) e o result.text junta os passos." },
    langchain: { score: 3, note: "Subagente como tool é o padrão da doc v1: um createAgent dentro de uma tool(). O middleware que tira os nomes (Go) se repete em cada agente, e o usage dos subagentes é somado à mão." },
  },
  10: {
    "ai-sdk": { score: 5, note: "maxRetries 2 por padrão, repete 429 com e sem Retry-After e erro de tool volta ao modelo sozinho. Trace no Langfuse pela mesma integração OpenTelemetry do Phoenix (@ai-sdk/otel). O mais leve para importar (≈85 ms, 90 MB)." },
    mastra: { score: 4, note: "O maxRetries do Agent é 0 por padrão: com 30% de falhas no modelo, 5 de 30 execuções caíram sem configurar e 30 de 30 passaram com 2. Tools dinâmicas pelo requestContext resolvem tools por execução. O exporter do Langfuse só vale para agentes registrados numa instância Mastra." },
    langchain: { score: 3, note: "Um 429 sem Retry-After não é repetido (o AsyncCaller trata como falta de capacidade e desiste): com o simulado sem o header, 18 de 100 caíram. O ChatOpenAI repete 6 vezes por padrão (aqui, 2). Trace pelo CallbackHandler do @langfuse/langchain. O mais pesado para importar (≈440 ms, 195 MB)." },
  },
};

/** Como cada framework vai resolver os próximos níveis (o roteiro do lab). */
export const PLAN: Record<number, Record<Framework, string>> = {
  4: { "ai-sdk": "Histórico e perfil em tabelas próprias no Postgres, janela de 6 mensagens na consulta e uma tool atualizarPerfil com o perfil no system prompt.", mastra: "Memory + PostgresStore (schema l4), lastMessages = 6 e working memory por resource com a tool nativa.", langchain: "createAgent com PostgresSaver (thread), PostgresStore (perfil entre threads), middleware de janela e perfil, e uma tool que grava no store." },
  5: { "ai-sdk": "Chunking nosso, embedMany, tabela pgvector em SQL, busca por cosseno e generateText com os trechos.", mastra: "MDocument.chunk recursivo, embeddings pelo roteador apontando para o Go, PgVector (createIndex, upsert, query) e um Agent que responde.", langchain: "RecursiveCharacterTextSplitter, OpenAIEmbeddings pelo Go, PGVectorStore com similaritySearch e uma chamada ao chat model." },
  6: { "ai-sdk": "Funções em sequência, um if no lugar do branch e generateText + Output.object em paralelo só nas linhas sem origem.", mastra: "createWorkflow ler → validar → .branch(classificar | sem-llm) → gerar-csv, com Zod em cada passo.", langchain: "StateGraph com aresta condicional, Send por linha ambígua e reducers para gateway, tokens e chamadas." },
  7: { "ai-sdk": "Estado da pausa em bench_aisdk_l7_runs (jsonb); retomar é relê-lo com update … returning.", mastra: "Passo aprovar com suspend() e snapshot no PostgresStore (schema l7); resume numa Mastra nova.", langchain: "Nó aprovar com interrupt() e PostgresSaver (schema l7); Command({ resume }) num grafo recompilado." },
  8: { "ai-sdk": "Promise.all gera e revisa os pendentes num laço de até 3 ciclos, com o estado num Map.", mastra: ".dountil() sobre um sub-workflow de ciclo: .parallel() com um passo por tom (pula o já aprovado) e um passo que junta.", langchain: "StateGraph com Send por tom pendente, nó revisor no fan-in, aresta condicional de volta e reducers no estado." },
  9: { "ai-sdk": "Cada especialista é uma tool do roteador que roda o próprio generateText; usage e agentes somados à mão.", mastra: "Supervisor nativo com agents: { financeiro, marketing, suporte }; o usage dos especialistas vem pelo onDelegationComplete.", langchain: "Cada especialista é um createAgent embrulhado numa tool() de outro createAgent." },
  10: { "ai-sdk": "generateText com maxRetries 2, tools com falha injetada e efeito colateral, trace pelo @ai-sdk/otel no Langfuse.", mastra: "Agent com tools dinâmicas pelo requestContext, maxRetries 2 configurado e o LangfuseExporter numa instância Mastra.", langchain: "createAgent com ChatOpenAI(maxRetries 2) e CallbackHandler do @langfuse/langchain." },
};

/** Nível 10 (tela): execuções simultâneas e falhas injetadas na tool do banco. */
export const STRESS_TOTALS = [10, 50, 100] as const;
export const STRESS_FAIL_RATES = [0, 0.1, 0.3] as const;
