# AI Lab

Bancada para testar frameworks de IA lado a lado: **geração de interface no front** e **bibliotecas de agente no backend**.
Todos os experimentos usam a mesma base (ClickHouse com dados fictícios da "Escola Online") e o mesmo provedor (OpenRouter, modelos gratuitos).

![Demonstração do AI Lab: no assistant-ui o chat gera um gráfico da receita; no ui-sdk o agente ajusta os controles do painel](docs/demo.gif)

Na demonstração: a home, o **assistant-ui** respondendo "Como evoluiu a receita mês a mês?" com gráfico e KPIs gerados pela IA, e o **ui-sdk** com o agente mudando métrica, agrupamento, tipo de gráfico e tabela do painel a partir de um pedido em texto. As esperas pelo modelo gratuito aparecem aceleradas 8×. Versão em vídeo, com mais qualidade: [docs/demo.mp4](docs/demo.mp4).

As telas ficam numa barra lateral, agrupadas por área (a lista está em `src/components/shell/nav.ts`; uma tela nova entra na área dela ali):

| Área | Telas |
|---|---|
| Chat | `/assistant-ui`, `/ui-sdk`: duas formas de interface gerada por IA |
| Modelos | `/parametros`, `/roteamento`, `/decisoes`, `/imagens`: escolher, ajustar e usar modelos |
| Engenharia | `/prompts`, `/frameworks`: construir em cima dos modelos |
| Produção | `/observabilidade`: traces, custo e latência |

A barra recolhe para só ícones (o botão `«` no topo dela; a escolha fica salva) e, no celular, vira um menu. O rodapé dela tem o engine e o modelo do chat e o tema.

## Rodando

```bash
docker compose up -d          # ClickHouse + seed (~5,6 milhões de linhas, ~30 s na primeira vez) e o Postgres da bancada /frameworks
cp .env.example .env.local    # e preencha OPENROUTER_API_KEY
npm install
npm run dev                   # http://localhost:3000

# opcional, para /decisoes (precisa de uv: https://docs.astral.sh/uv/)
npm run laya                  # Laya em http://127.0.0.1:8010 (baixa ~1,3 GB na 1ª vez)
npm run kev                   # Kev 0.8B em http://127.0.0.1:8009 (clona o repo e baixa ~2 GB na 1ª vez)

# opcional, para /imagens (também com uv; Mac com Apple Silicon)
npm run imagem:preparar       # 1ª vez: baixa o FLUX.2 klein 4B (~16 GB) e salva comprimido em .image-models/ (8 GB)
npm run imagem                # servidor de imagem em http://127.0.0.1:8011

# opcional, traces também no Arize Phoenix (open source, com Postgres)
docker compose -f phoenix/docker-compose.yml up -d   # http://localhost:6006
```

ClickHouse Play (SQL no navegador): http://localhost:8123/play (usuário `ai_reader` / senha `ai_reader`).
Para recriar a base do zero: `docker compose down -v && docker compose up -d`.

> Já tinha o ClickHouse rodando antes da observabilidade, dos prompts e das decisões? Crie as tabelas novas sem apagar nada:
> `for f in clickhouse/init/0{4,5,6}-*.sql; do docker exec -i ai-lab-clickhouse clickhouse-client --user admin --password admin --multiquery < $f; done`

## Experimentos de front

| Rota | Biblioteca | Ideia |
|---|---|---|
| `/assistant-ui` | [assistant-ui](https://www.assistant-ui.com) | **Chat gera a interface.** O modelo escolhe ferramentas (`showChart`, `showKpis`, `showTable`, `runQuery`) e cada resultado vira um componente React dentro da conversa. |
| `/ui-sdk` | [ui-sdk](https://ui-sdk.dev) | **Agente opera a interface.** O painel já existe, feito com componentes ui-sdk. O modelo lê e mexe nos controles pela ponte de agente (`snapshot` / `act` / `query`), e o painel busca os dados sozinho. Se você mexer à mão, o agente fica sabendo na próxima mensagem. |

Os dois usam os mesmos componentes visuais (`src/components/genui`), então a comparação é sobre a **forma de integrar a IA**, não sobre o visual.

## Engines de backend (troca por flag)

Toda conversa passa por **uma rota**, `POST /api/chat`, que recebe `{ scenario, engine, model, messages }`.

- `engine` vem do seletor da barra lateral. Sem ele, vale `AI_ENGINE` do `.env.local`, e depois o padrão `ai-sdk`.
- Hoje existe o engine `ai-sdk` (Vercel AI SDK 7). LangChain e Mastra aparecem no seletor como "em breve".

```
src/
  core/                 # NÃO depende de framework de IA
    data/               # ClickHouse (usuário somente leitura) + leitura do schema
    tools/              # ferramentas neutras: zod/JSON Schema + execute
    scenarios/          # cenário = prompt + ferramentas de um experimento
    dashboard/          # painel do ui-sdk: opções e SQL (sem LLM)
    models.ts           # modelos free do OpenRouter
    engines-catalog.ts  # lista de engines (para o seletor)
  engines/
    types.ts            # contrato ChatEngine
    ai-sdk/             # implementação com Vercel AI SDK
    index.ts            # registro + escolha por flag
  app/api/chat          # rota única -> engine escolhido
```

### Adicionar um engine (ex.: LangChain)

1. Crie `src/engines/langchain/index.ts` exportando um `ChatEngine` com `handle({ messages, scenario, model, context })`.
2. Converta `scenario.tools` (ToolDef neutro) para ferramentas da biblioteca. Ferramenta **sem** `execute` é do navegador: só repasse a chamada.
3. Devolva o stream no protocolo **UI Message Stream do AI SDK**, que é o que os dois fronts entendem (para LangChain existe o adaptador `@ai-sdk/langchain`).
4. Registre em `src/engines/index.ts` e marque `ready: true` em `src/core/engines-catalog.ts`.

## Observabilidade (`/observabilidade`)

![Observabilidade: o guia de como o trace funciona e das ferramentas, os KPIs de tokens e custo, a troca do modelo de referência para GPT-5, a lista de execuções e a linha do tempo de uma execução com a entrada e a saída de cada ferramenta](docs/clips/observabilidade.gif)

No clipe: o guia do trace de IA (onde nasce, quem coleta, onde fica guardado e as ferramentas lado a lado), os números do dia, o custo recalculado para outro modelo pago, as execuções (inclusive as do sandbox, com a versão do prompt) e o detalhe de uma execução, com a linha do tempo dos passos e o que cada ferramenta recebeu e devolveu. Vídeo com mais qualidade: [docs/clips/observabilidade.mp4](docs/clips/observabilidade.mp4).

Cada chamada ao modelo fica registrada: tokens, custo, tempo de cada passo e o que cada ferramenta fez. Tudo usa o sistema de **telemetria do AI SDK 7** (`telemetry.integrations`). A tela própria não usa SDK de terceiros; o Arize Phoenix (opcional, abaixo) recebe os mesmos dados por OpenTelemetry.

- **Guia na própria tela.** Um bloco no topo (abre na 1ª visita e lembra se você fechou) explica:
  - o caminho do trace: nasce no servidor, o AI SDK coleta, as integrações levam, um banco guarda e uma tela mostra;
  - o que são trace, span e sessão;
  - quando usar ClickHouse e quando usar Postgres;
  - os cuidados com os dados.

  Também traz uma tabela com esta tela, o Phoenix, o DevTools, o Langfuse e as opções em nuvem: onde cada uma roda, onde guarda e para que serve. No fim, explica como levar tudo para um servidor.
- **Integração própria → ClickHouse.** `src/engines/ai-sdk/telemetry.ts` implementa a interface `Telemetry` do AI SDK (`onStart`, `onStepEnd`, `onToolExecutionEnd`, `onEnd`, `onAbort`, `onError`). No fim da chamada, grava em `ai_obs.runs`, `ai_obs.steps` e `ai_obs.tool_calls`.
- **O que aparece na tela:**
  - execuções e conversas;
  - tokens de entrada, saída, raciocínio e cache;
  - p50/p95 de duração e tempo até o 1º token;
  - tokens por segundo de cada modelo;
  - chamadas, erros e duração de cada ferramenta.

  Clique numa execução para ver a linha do tempo dos passos (espera × geração × ferramentas), com a entrada e a saída de cada ferramenta.
- **Custo.** O OpenRouter informa o custo real de cada passo (`usage: { include: true }`). Os modelos free custam US$ 0, então a tela também mostra **quanto o mesmo uso custaria num modelo pago**, com os preços da API pública de modelos do OpenRouter (dá pra escolher o modelo).
- **Conversas e turnos.** A rota recebe o `id` da conversa que o `useChat` manda. No ui-sdk, as ferramentas `snapshot`, `act` e `query` rodam no navegador: elas aparecem como "roda no navegador", e a resposta seguinte vira uma execução de **continuação** do mesmo turno.
- **AI SDK DevTools (oficial da Vercel).** Em desenvolvimento, as mesmas chamadas também vão para o `DevToolsTelemetry`, com o prompt e a resposta crus. Para abrir o viewer: `npm run devtools` → http://localhost:4983. Os dados ficam em `.devtools/`, que está no `.gitignore`.
- **Isolamento.** As tabelas ficam no database `ai_obs`, com um usuário próprio (`ai_obs`: só `SELECT` e `INSERT` ali). O `ai_reader` da IA não enxerga essas tabelas. Os registros expiram em 90 dias (TTL).

### Também no Arize Phoenix (OpenTelemetry, guardado em Postgres)

![Arize Phoenix: o trace de uma pergunta em árvore, com agente, passos, chamadas ao modelo e ferramentas, e o erro de SQL de uma ferramenta](docs/clips/phoenix.png)

O mesmo chat pode mandar os traces também para o [Arize Phoenix](https://github.com/Arize-ai/phoenix), que é open source e roda local. É um jeito pronto de guardar e ver trace, para comparar com a tela própria. Aqui ele grava num **Postgres** em vez do ClickHouse.

```bash
docker compose -f phoenix/docker-compose.yml up -d   # http://localhost:6006
# login: admin@localhost / ai-lab-local
```

No `.env.local` (os valores do `.env.example` já servem para o Phoenix local): `PHOENIX_COLLECTOR_ENDPOINT=http://localhost:6006` e `PHOENIX_API_KEY`. Sem `PHOENIX_COLLECTOR_ENDPOINT`, o Phoenix fica desligado e nada muda.

- **Como chega lá.** `src/engines/ai-sdk/phoenix.ts` cria a integração `OpenTelemetry` do `@ai-sdk/otel`. O processador da OpenInference (`@arizeai/phoenix-otel`) traduz os spans `gen_ai.*` para o formato do Phoenix, e o exporter manda tudo por OTLP para `/v1/traces`. Ela entra na lista `telemetry.integrations` ao lado do ClickHouse e do DevTools: integrações por chamada substituem as globais, por isso não usamos `registerTelemetry`.
- **O que aparece:** cada pergunta vira um trace em árvore (`invoke_agent <cenário>` → `step N` → `chat <modelo>` → `execute_tool <ferramenta>`). Cada span tem prompt de sistema, mensagens, raciocínio, chamadas de ferramenta com argumentos, tokens (inclusive cache) e erros.
- **Conversas.** O `id` da conversa vira `session.id`, então a aba **Sessions** junta os turnos. `chatId`, `turn`, `scenario`, `promptVersion` e `source` viram metadados filtráveis. Só essas chaves saem do processo (`telemetry.includeRuntimeContext`). Cabeçalhos HTTP nunca são enviados, porque podem levar a chave do OpenRouter.
- **Só os spans de IA.** O provider não é registrado como global, então as rotas e os `fetch` do Next.js não vão para o Phoenix.
- **Decisões também.** O LLM de referência da `/decisoes` (`decide.ts`) manda o trace dele como `decisoes-llm`.
- **Diferenças para a tela própria.**
  - No Phoenix, se uma ferramenta deu erro, o trace inteiro aparece como erro, mesmo quando o modelo se corrige depois.
  - O custo do Phoenix vem da tabela de preços dele, e não do custo real do OpenRouter. Nos modelos free dá US$ 0 nas duas telas.
- **Infra.** O compose tem 3 serviços: o Phoenix, um Postgres 17 (sem porta exposta) e o `phoenix-init`, que roda uma vez para não obrigar a trocar a senha do admin no 1º login. O login fica ligado, como seria num servidor. O assistente do Phoenix não roda bash no servidor. Para parar: `docker compose -f phoenix/docker-compose.yml down` (acrescente `-v` para apagar os dados).

## Prompts versionados + sandbox (`/prompts`)

![Prompts: guia de versionamento, os quatro registros, a lista de versões com o prompt final e o sandbox rodando a v2 ao lado da produção](docs/clips/prompts.gif)

No clipe: o guia, os registros (ClickHouse, Langfuse, PromptLayer, Braintrust) com o acesso de cada um, a v2 ("abrir a resposta com KPIs") com o prompt final já preenchido e o sandbox comparando produção (v1) × v2 na mesma pergunta, com tempo e tokens de cada lado. A espera pelo modelo aparece acelerada 12×. Vídeo com mais qualidade: [docs/clips/prompts.mp4](docs/clips/prompts.mp4).

O prompt de sistema de cada experimento fica num **registro de prompts** no ClickHouse, como no Langfuse ou no PromptLayer. O app tem uma tela para editar, testar e publicar. A página também traz um guia explicando a prática.

- **Template com variáveis.** `{{hoje}}`, `{{banco}}` (schema + regras de SQL) e `{{controles}}` (opções do painel do ui-sdk) são preenchidas na hora (`src/core/scenarios`).
- **Versões imutáveis** em `ai_obs.prompt_versions`. Editar = salvar a próxima versão, com uma nota dizendo o que mudou. A v1 nasce do texto do código, que também serve de reserva se o banco cair.
- **Rótulo `production`** (`ai_obs.prompt_labels`): o chat lê o rótulo a cada pedido, com cache de 5 s. **Publicar** e **fazer rollback** = mover o rótulo, sem deploy.
- **Sandbox:** roda uma pergunta com o rascunho (ou uma versão salva) **ao lado da produção**, pela mesma rota `/api/chat`, com as mesmas ferramentas e os dados reais do ClickHouse. Tokens e tempo chegam pelo `messageMetadata` do AI SDK. No ui-sdk, as ferramentas do navegador aparecem como plano (o sandbox não tem o painel).
- **Execução ligada à versão:** cada run grava `prompt_version` (0 = rascunho) e `source` (`chat` ou `sandbox`). A lista de versões mostra execuções, média de tokens, tempo e erros de cada versão, e a Observabilidade mostra a versão de cada execução.
- Tabelas: `clickhouse/init/05-prompts.sql`. Num ClickHouse que já existia, aplique como o `04` (comando lá em cima).

### Trocar o registro de prompts (ClickHouse, Langfuse, PromptLayer, Braintrust)

Na tela de prompts, o bloco "Onde o prompt mora" troca o registro, do mesmo jeito que o seletor troca o engine. A escolha vale para a tela e para o chat. Todos seguem a interface `PromptStore` (`src/core/prompts/stores`), com a mesma ideia: versões imutáveis e um rótulo de produção.

| Registro | Onde roda | Como configurar | Observação |
|---|---|---|---|
| ClickHouse (nosso) | banco do lab | nada | duas tabelas feitas à mão |
| Langfuse | **local**, via Docker | `docker compose -f langfuse/docker-compose.yml up -d` → http://localhost:3100 (login `admin@ai-lab.local` / `ai-lab-local`) | open source; rótulos `production`/`latest`, editor, playground e "Linked Generations" |
| PromptLayer | nuvem | `PROMPTLAYER_API_KEY` no `.env.local` | rótulo de produção é o release label `prod`; a nota de versão tem limite de 72 caracteres; não há API para listar versões (busca uma a uma) |
| Braintrust | nuvem | `BRAINTRUST_API_KEY` no `.env.local` | versões são ids de transação (viram 1, 2, 3 aqui). Environments ("production") só existem no plano Pro: no grátis, o ponteiro de produção fica no nosso ClickHouse. Com `BRAINTRUST_ENVIRONMENTS=1` passa a usar o recurso nativo |

O Langfuse local usa cerca de 2 a 3 GB de RAM e não expõe portas de banco (o ClickHouse do lab já usa 8123/9000). Para parar: `docker compose -f langfuse/docker-compose.yml down` (acrescente `-v` para apagar os dados).

## Roteamento multi-modelo (`/roteamento`)

![Roteamento: o mesmo prompt em 12 estratégias do OpenRouter; cada cartão mostra o provedor e o modelo que atenderam, o custo e a lista de candidatos, e a tabela de provedores marca quem cada estratégia escolheu](docs/clips/roteamento.gif)

No clipe: a corrida com as 12 estratégias, quem atendeu cada uma, o "por que esse?" com os candidatos na ordem do OpenRouter e a tabela de provedores reordenada por tokens/s e latência. A espera pelas respostas aparece acelerada 8×. Vídeo com mais qualidade: [docs/clips/roteamento.mp4](docs/clips/roteamento.mp4).

O OpenRouter escolhe em dois níveis, e a tela mostra os dois lado a lado com o mesmo prompt:

- **Provedor:** o mesmo modelo aberto roda em vários provedores (DeepInfra, Together, CoreWeave...), com preço, latência e velocidade diferentes. O objeto `provider` no pedido decide qual atende.
- **Modelo:** com `models: [...]` o OpenRouter também escolhe o modelo. Sem mais nada, é fallback em ordem. Com `provider.sort: { by, partition: "none" }`, ele junta os provedores de todos os modelos da lista e pega o melhor no critério pedido.

| Estratégia | O que vai no pedido |
|---|---|
| Padrão | só `model` (balanceamento do OpenRouter) |
| Mais barato / Mais tokens/s / Menor latência | `provider: { sort: "price" \| "throughput" \| "latency" }` (atalhos `:floor` e `:nitro`) |
| Barato, mas rápido | `sort: "price"` + `preferred_max_latency: { p90: 2 }` + `preferred_min_throughput: { p50: 50 }` |
| Grátis | `model: "<id>:free"` |
| Fallback em ordem | `models: [a, b, c]` |
| Mais barato / mais rápido / menor latência entre os modelos | `models: [...]` + `provider: { sort: { by, partition: "none" } }` |
| Auto Router | `model: "openrouter/auto"` + `plugins: [{ id: "auto-router", allowed_models, cost_tier: "low" }]` |
| Roteador grátis | `model: "openrouter/free"` |

- **Como usar:** escreva o prompt, escolha o modelo das estratégias de provedor e a lista de modelos das estratégias de modelo (a ordem conta no fallback), e clique em **Correr**. Com **3 rodadas** dá para ver o Padrão trocando de provedor e os `sort` ficando no mesmo.
- **Cada cartão mostra:** o provedor e o modelo que atenderam, o tempo até o primeiro token, o tempo total, os tokens/s, o custo real e, em "Por que esse?", os candidatos na ordem que o OpenRouter considerou. Abaixo, a **tabela de provedores** do modelo (preço, latência p50/p90, tokens/s e uptime dos últimos 30 min) marca quem cada estratégia escolheu.
- **Como funciona:** `src/core/routing/openrouter.ts` chama a API do OpenRouter direto com `fetch`, sem o AI SDK, para mostrar o JSON de roteamento e ler o stream cru. Cada pedaço do stream traz `provider` e `model`, e o último traz `usage.cost`. O cabeçalho `X-OpenRouter-Metadata: enabled` faz a resposta trazer também `openrouter_metadata`, com a estratégia, a região e os candidatos. A tabela vem de `GET /api/v1/models/{id}/endpoints`, e o saldo de `GET /api/v1/credits`. As estratégias ficam em `src/core/routing/catalog.ts`; a rota é `POST /api/routing`, e `GET /api/routing?model=` devolve a tabela e o saldo.
- **Custo:** resposta de até 300 tokens, sem raciocínio. Uma corrida com as 12 estratégias custou por volta de US$ 0,0004 nos modelos daqui. A tela mostra o saldo e o gasto da corrida, e desliga as estratégias pagas se o saldo ficar abaixo de 1 centavo. A rota só aceita os modelos do catálogo, para ninguém mandar um modelo caro pela tela.
- **O que aprendemos na primeira corrida (01/12/2026):**
  - O "mais barato" do Nemotron caiu na Darkbloom, que é barata mas leva ~6 s para o primeiro token. O "Barato, mas rápido" caiu na Crusoe, quase pelo mesmo preço e com ~0,5 s.
  - Juntando os três modelos, o mais barato foi o DeepSeek V4.1 Flash e o de menor latência foi o Gemma 4 31B, cada um num provedor diferente.
  - Sem `cost_tier: "low"`, o Auto Router recusa perguntas de explicar com 404 ("No model left by the jev-router model lists"): ele sobe a pergunta de nível e nenhum modelo barato da lista é aceito. A mensagem de erro indica que o Auto Router usa o Jev para classificar o pedido.
- **Limites dos modelos grátis:** 20 pedidos por minuto e 50 por dia, ou 1.000 por dia para contas que já compraram US$ 10 em créditos. A variante `:free` normalmente tem um provedor só, então ordenar provedores não muda nada nela.

## Parâmetros de geração (`/parametros`)

![Parâmetros: as probabilidades reais do próximo token mudando com temperatura, min-p e top-p; o mesmo slogan gerado com 6 configurações, com a temperatura 1,9 virando lixo e o min-p consertando; e o guia de cada parâmetro](docs/clips/parametros.gif)

No clipe: as barras de probabilidade do próximo token mudando com a temperatura, o min-p e o top-p cortando os candidatos fracos, 100 sorteios, o mesmo slogan gerado com 6 configurações e o guia com as receitas. A espera pelas respostas aparece acelerada 8×. Vídeo com mais qualidade: [docs/clips/parametros.mp4](docs/clips/parametros.mp4).

Explica temperatura, top-p, top-k, min-p, top-a, as penalidades (frequência, presença, repetição), `max_tokens`, `stop`, `seed`, `logit_bias` e `logprobs`, em três partes:

1. **O sorteio do próximo token.** Uma chamada ao Mistral Nemo traz os 20 candidatos mais prováveis para o 1º token da resposta (`logprobs` + `top_logprobs: 20`). Os controles de temperatura, top-k, top-p e min-p aplicam a mesma conta do servidor de inferência no navegador, na hora: a barra clara é a chance original, a cheia é a chance depois dos parâmetros, e os cortados aparecem riscados com o motivo. "Sortear 100×" mostra quantas vezes cada token sairia. Dá para fazer isso sem chamar a API de novo porque os logprobs que voltam são os do modelo, antes da temperatura: o mesmo token deu 91,8% com temperatura 0,2 e 91,4% com 1,5.
2. **Na prática.** O mesmo prompt em 6 configurações, 3 vezes cada, de verdade: Robô (temperatura 0), Equilibrado, Criativo, Sem freio (1,9), Sem freio + min-p e uma Personalizada com todos os parâmetros. Cada cartão diz quantas das 3 respostas saíram diferentes.
3. **Guia.** Um cartão por parâmetro, com o nome na API e no AI SDK, o intervalo, o que faz, quando usar e um exemplo da Escola Online. Também traz receitas por tarefa (SQL, triagem, chat, marketing, brainstorm, testes), os cuidados e um exemplo de código com o AI SDK e com a API.

- **Como funciona:** a matemática fica em `src/core/sampling/math.ts` (temperatura → top-k → top-p → min-p → renormaliza → sorteia), e os textos do guia e os presets em `src/core/sampling/catalog.ts`. `POST /api/sampling/distribution` devolve os candidatos e `POST /api/sampling/generate` gera uma resposta. A rota valida os parâmetros (só os conhecidos, dentro dos intervalos da API, até 400 tokens). Os pedidos vão com `provider.require_parameters: true`, para o OpenRouter só usar provedores que aceitam todos os parâmetros: sem isso, um parâmetro não suportado é ignorado em silêncio.
- **Custo:** o Mistral Nemo custa US$ 0,03 por milhão de tokens de saída. A busca de candidatos sai por ~US$ 0,000001, e a comparação inteira (18 respostas) por menos de US$ 0,0001.
- **O que apareceu nos testes (01/12/2026):**
  - Com temperatura 1 e nenhum corte, o modelo sorteou de verdade tokens com menos de 1% de chance ("ok" em "escolha um número de 1 a 10"). Com min-p 0,1 eles são cortados.
  - Temperatura 1,9 sem corte gerou texto sem sentido, misturando idiomas. A mesma temperatura com min-p 0,1 gerou slogans normais.
  - Com temperatura 1,2, o Nemo já soltou lixo em 1 de 3 respostas, por isso o preset Criativo usa 1,0. A faixa boa muda de modelo para modelo.
  - Pela documentação do OpenRouter, o Claude Sonnet 5 e o Opus 4.7 ignoram `temperature`, `top_p` e `top_k` sem dar erro.

## Frameworks: AI SDK × Mastra × LangChain (`/frameworks`)

![Frameworks: no modo Demonstração, o chat em stream no AI SDK, o agente do Mastra chamando as três tools para responder o MRR de novembro e a memória do LangChain lembrando o nome numa sessão nova; no fim, o modo Benchmark com a tabela dos três](docs/clips/frameworks.gif)

No clipe: o nível 1 (chat em stream), o nível 3 (cada chamada de tool com argumentos e resultado), o nível 4 (o que ficou gravado na memória e o que entrou no contexto em cada sessão) e a troca para o modo Benchmark. As esperas pelo modelo aparecem aceleradas 4×. Vídeo com mais qualidade: [docs/clips/frameworks.mp4](docs/clips/frameworks.mp4).

O mesmo problema resolvido com três frameworks, em 10 níveis que vão do chat ao stress de produção. O **AI SDK** puro é a linha de base, para ver o que o **Mastra** e o **LangChain** (v1 + LangGraph) acrescentam. Os 10 níveis rodam.

| Nível | O que faz | Testa |
|---|---|---|
| 1. Chat com streaming | responde em stream; trocar de modelo é trocar um id | setup, boilerplate, DX inicial |
| 2. Saída estruturada | linha de venda em texto livre → JSON validado (cliente, valor, produto, data), 50 exemplos com gabarito | Zod, retry quando o schema falha, taxa de acerto |
| 3. Agent com tools | "qual o MRR de novembro?" com 3 tools (banco mock, cálculo, formatação), 6 perguntas com resposta conhecida (uma de erro de tool) | tool calling, tipagem, erro de tool |
| 4. Memória | 5 roteiros de conversa em várias sessões (perfil, preferência, fato atualizado, histórico longo) com janela de 6 mensagens, tudo no Postgres | threads, working memory, controle da janela |
| 5. RAG | 10 documentos (políticas internas e FAQ) e 30 perguntas com gabarito e fonte, 2 sem resposta na base | chunking, embeddings, pgvector, citação da fonte |
| 6. Workflow com ramificação | pipeline de NF: ler CSV, validar, separar Guru × Asaas, LLM só nas linhas sem origem, CSV final; 3 lotes | passos tipados, branch, quanto fica determinístico |
| 7. Human-in-the-loop | o mesmo pipeline pausa com as sugestões do LLM, o estado vai para o Postgres e a retomada usa objetos novos, como depois de um restart | durabilidade da pausa, retomada |
| 8. Paralelismo e revisão | 3 emails de lançamento (tons direto, inspirador e consultivo) gerados em paralelo, revisão por regras fixas e por um revisor LLM, e só os reprovados são refeitos, até 3 ciclos; 3 briefings | fan-out, laço com limite, estado entre ciclos |
| 9. Multi-agente | supervisor que delega para financeiro, marketing e suporte, cada um com as suas tools; 6 perguntas (duas pedem dois agentes, uma fora de escopo) | roteamento, contexto entre agentes |
| 10. Produção e stress | o agente do nível 3 com falha injetada na tool, uma tool com efeito colateral e um modelo simulado que devolve 500/429; até 100 execuções simultâneas, traces no Langfuse, cold start e evals no CI | retries, idempotência, memória, observabilidade |

**De onde vêm os modelos:** o seletor tem grupos. Os modelos do **OpenRouter** gastam créditos. Os **grátis**, também do OpenRouter, têm limite de 20 pedidos por minuto e caem com 429 com frequência, então servem para testar o código, não para medir latência. Os do **OpenCode Go** entram na sua assinatura mensal (id `opencode-go/<modelo>`, chave em `OPENCODE_API_KEY`). Com um modelo do Go escolhido, a tela mostra quanto da assinatura já foi usado na janela de 5 h, na semana e no mês (`/api/bench/usage`). O **simulado** (`mock/f10` = 10% de falhas) só aparece no nível 10.
- O Go fala a API da OpenAI em `https://opencode.ai/inference/go/openai/v1`. Cada framework se conecta do seu jeito: o AI SDK usa `@ai-sdk/openai-compatible`, o Mastra recebe um objeto `{ id, url, apiKey, headers }` e o LangChain usa o `ChatOpenAI` com outra `baseURL`. O simulado vai pelo mesmo caminho.
- O Go foi feito para coding agents e monitora o tráfego. Por isso a bancada se identifica com um User-Agent próprio (`ai-lab-bench/1.0`) e manda um `x-opencode-session` por caso (`src/core/bench/providers.ts`). O teste de carga com modelo de verdade fica limitado a 20 execuções, 5 ao mesmo tempo.
- Os embeddings do RAG (`text-embedding-3-small`) também vêm do Go, que os libera para qualquer cliente. São iguais nos três.

**Antes de rodar os níveis 4 a 10:** suba o Postgres da bancada (com pgvector, porta 5433) com `docker compose up -d bench-db`. Memória, vetores, snapshots e checkpoints dos três ficam nele, cada framework com as próprias tabelas ou schema (`l4`, `l7`). Para os traces do nível 10, suba também o Langfuse (`docker compose -f langfuse/docker-compose.yml up -d`, http://localhost:3100).

**Dois modos em cada nível:**
- **Demonstração** (o padrão): use o nível como no dia a dia, num framework de cada vez. Você conversa com o chat, pergunta para o agente, o RAG ou o supervisor, conversa com a memória (com botões de "Nova sessão" e "Esquecer tudo"), cola um CSV no pipeline, aprova ou corrige as linhas na pausa e preenche um briefing de email. O resultado aparece com a demonstração do nível (abaixo). A conversa da memória e a pausa do nível 7 ficam salvas no navegador e o estado de verdade no Postgres: dá para recarregar a página, ou reiniciar o servidor, e continuar de onde parou. Quem roda é `/api/bench/play`, com o mesmo código de cada framework.
- **Benchmark**: compara os três nos casos fixos, com gabarito, como descrito a seguir. Os resultados ficam salvos no navegador.

**Como usar o benchmark:** escolha o nível e o modelo (o mesmo nos três), quantas vezes cada caso roda (ou quantos casos, nos níveis 2 e 5) e clique em **Rodar nos 3**. A tabela compara:
- acerto, contra o gabarito;
- p50 e p95 do tempo, e o tempo até o 1º token no nível 1;
- tokens e custo médio e total;
- métricas do nível: retries (2), passos (3), tokens de entrada na última pergunta (4), fonte certa recuperada (5), chamadas ao LLM (6 e 8), linhas na pausa, tempo da retomada e sugestões aceitas (7), ciclos (8), agentes acionados e roteamento certo (9);
- linhas de lógica e nota de DX.

Cada coluna mostra o código do nível, a nota de DX com o que atrapalhou, cada execução (com o erro quando houver) e uma **demonstração** da execução escolhida, do jeito que faz sentido para o nível. Clique numa execução da lista para ver outra.

| Nível | A demonstração mostra |
|---|---|
| 1 | o chat, com a resposta chegando em stream |
| 2 | o texto livre e o JSON extraído campo a campo contra o gabarito |
| 3 | cada tool chamada, com argumentos, resultado (ou erro) e tempo, e a resposta |
| 4 | as sessões como conversa; em cada turno, o que estava no contexto (o perfil e as mensagens da janela) e, no fim, o que ficou gravado na memória e em que tabela |
| 5 | os trechos recuperados, com a fonte certa marcada, e a resposta com a citação |
| 6 | os passos do workflow e o caminho de cada linha (direto, recusada ou pelo LLM) |
| 7 | a pausa (sugestões do LLM), a decisão do humano e a retomada só do Postgres, com onde cada framework guardou o estado |
| 8 | os 3 emails com aprovação e o comentário do revisor |
| 9 | a delegação (supervisor → especialistas) e as tools de cada especialista |

As chamadas de tool vêm das tools neutras: cada uma anota a chamada num registro da execução (`src/core/bench/tool-log.ts`, com AsyncLocalStorage), sem mexer no código dos frameworks. O nível 10 tem um painel próprio: escolha quantas execuções simultâneas (10, 50 ou 100), a taxa de falha da tool e se manda traces ao Langfuse. Os três rodam um de cada vez, e a tabela mostra acerto, p50/p95, vazão, heap, duplicatas do efeito colateral e o cold start (importar o framework num processo Node novo).

**Regras para ser justo:**
- mesmo modelo, temperatura 0, `max_tokens` 2048 e os mesmos prompts, dados e tools nos três;
- os mesmos tetos: 12 chamadas ao modelo por agente (níveis 3 e 9), janela de 6 mensagens (4), trechos de 600 caracteres e top-K 4 (5), 3 ciclos de revisão (8), 2 retries de chamada ao modelo (10);
- custo = tokens × preço público do modelo (do OpenRouter ou da tabela do Go), porque cada framework expõe o custo de um jeito. Na assinatura, o que desconta da cota é menos que isso;
- no RAG, o tempo do caso é só a pergunta: a indexação (uma vez por framework) aparece à parte;
- as versões exatas dos pacotes aparecem no topo da tela.

**Como funciona:**
- **O que é neutro** (dados, gabarito, prompts, tools, regras do pipeline, preço e o Postgres) fica em `src/core/bench`.
- **Cada framework** implementa o mesmo contrato (`BenchImpl`) em `src/engines/<framework>/bench/`, com um arquivo por nível (`l1-chat.ts` … `l10-stress.ts`). As linhas de lógica são contadas nesses arquivos, sem imports, comentários e linhas vazias.
- **Executores** em `src/engines/bench-levels/` montam cada caso (sessões da memória, indexação do RAG, pausa e retomada do HITL) e pontuam pelo gabarito. O de stress fica em `src/engines/bench-stress.ts`.
- **Rotas:** `/api/bench/run` roda um caso e mede (NDJSON em stream no nível 1). `/api/bench/meta` devolve os casos, o código e as versões. `/api/bench/stress` roda o teste de carga (POST) e o cold start (GET). `/api/bench/mock/v1/chat/completions` é o modelo simulado. `/api/bench/usage` mostra o consumo do Go.

**Evals no CI:** `npm run bench:eval` roda o nível 10 com o modelo simulado (30 execuções simultâneas por framework, 10% de falhas no modelo e na tool) e falha se algum framework acertar menos de 28 de 30 ou duplicar o efeito colateral. Exigir 30 de 30 deixaria o CI instável: com 10% de falha e 2 retries, ≈0,4% das execuções caem por três falhas seguidas, o que é esperado. Não custa nada e não precisa de chave. `npm run bench:eval:real` roda casos com gabarito dos níveis 2, 3, 5 e 9 num modelo de verdade (`BENCH_MODEL`, padrão DeepSeek V4.1 Flash pelo Go) e falha abaixo de 70% (`BENCH_MIN`). Os dois esperam o app de pé (`BENCH_URL`). O workflow `.github/workflows/bench-evals.yml` roda o primeiro em todo PR que mexe na bancada, com o Postgres como serviço, e o segundo sob demanda (precisa do segredo `OPENCODE_API_KEY`).

**Deploy no Coolify:** ainda não foi feito. O app sobe com `npm run build` e `npm start`. Precisa de um Postgres com pgvector (`BENCH_DATABASE_URL`) e das chaves `OPENROUTER_API_KEY` e `OPENCODE_API_KEY`. O Langfuse (`LANGFUSE_*`) é opcional. Para o nível 10 em produção, `PORT` tem que ser a porta em que o app escuta, porque o modelo simulado é chamado em `localhost`.

**O que apareceu nos testes** (DeepSeek V4.1 Flash pelo Go; GPT-OSS 120B nos níveis 1 a 3; poucas rodadas, então é tendência, não conclusão):
- **Nível 1:** os três dão 100%, com o mesmo número de tokens e p50 de 1,9 a 2,3 s.
- **Nível 2:** o acerto ficou entre 70% e 90% e **muda entre rodadas mesmo com temperatura 0**. Os três erram a mesma linha ("fechei … c/ Diego Rocha hj"), então isso é limite do modelo, não do framework.
- **Nível 3:** o desenho da tool importa mais que o framework. Com o banco devolvendo só o valor do ciclo, o modelo somava assinatura por assinatura e estourava o teto nos três. Com o `valorMensal` pronto, resolve em cerca de 4 passos. No LangChain, o limite padrão de 25 passos do grafo estourou antes do nosso teto. No Mastra, o `result.text` junta o texto de todos os passos (de novo nos níveis 4 e 9).
- **LangChain pelo OpenCode Go:** GPT e Claude recusaram o histórico do `createAgent`, porque o agente põe `name` nas mensagens da IA e das tools e o Go não consegue manter esse campo ao traduzir para a API nativa desses modelos. O OpenRouter ignora o campo. Foi preciso um middleware para tirar os nomes, repetido em cada agente. AI SDK e Mastra funcionaram sem ajuste.
- **Nível 4:** os três passaram nos 5 roteiros. A janela funciona nos três (≈620 a 900 tokens de entrada na última pergunta), e o fato do começo da conversa só sobrevive porque foi gravado no perfil. A working memory do Mastra vem pronta, mas as instruções dela custam ≈3× mais tokens de entrada por turno (≈2,2 mil).
- **Nível 5:** 24 de 24 perguntas testadas certas, com a fonte certa recuperada em todas e as perguntas fora da base recusadas. Nenhum dos três sabe dizer "este corpus já está indexado": cada um precisou de um truque (coluna com hash, hash no nome do índice, hash no metadata).
- **Nível 6:** tudo é determinístico, menos a escolha do gateway nas linhas sem origem: 5 chamadas ao LLM por lote, e 0 no lote sem linhas ambíguas, o que prova que o ramo funciona. O AI SDK é o mais curto (37 linhas, um `if` no lugar do branch); o Mastra, o mais verboso (85).
- **Nível 7:** a pausa fica no Postgres de três jeitos: uma linha jsonb nossa no AI SDK (≈1,4 KB), um snapshot do Mastra (≈5,7 KB, com 45 tabelas `mastra_*` no schema) e ≈7 checkpoints por thread no LangGraph. A retomada leva ≈2 ms no AI SDK, ≈25 ms no LangGraph e ≈40 ms no Mastra. O Mastra barra a retomada dupla sozinho. No LangGraph, o nó interrompido roda de novo do começo ao retomar. Também testamos o restart de verdade: começar num processo Node, encerrar e retomar em outro.
- **Nível 8:** os três passaram nos 3 briefings, em 1 a 3 ciclos. Quase todas as reprovações vieram do revisor LLM (as regras fixas passaram nos emails finais), por isso o número de ciclos varia entre frameworks com o mesmo modelo e temperatura 0. Com temperatura 0, a nova versão só muda porque o prompt leva o rascunho anterior e o feedback. "Refazer só os reprovados" é um `filter` no AI SDK e um `Send` por tom no LangGraph, mas não cabe no `.parallel()` do Mastra, que roda todos os ramos: cada passo precisa saber se deve pular.
- **Nível 9:** os três rotearam certo em todos os casos, inclusive os que pedem dois agentes, e recusaram a pergunta fora de escopo sem chamar ninguém. Nos três, o uso de tokens do supervisor **não inclui** o dos subagentes: sem somar à mão (ou pelo `onDelegationComplete` no Mastra), o custo sai subestimado. O Mastra passa a conversa inteira do supervisor para cada especialista (1,5 a 2× mais tokens de entrada).
- **Nível 10, 100 execuções simultâneas com 10% de falhas no modelo e na tool:** os três acertaram 100 de 100, sem nenhuma duplicata do efeito colateral. Dois achados de configuração:
  - **LangChain:** não repete um 429 que chega sem `Retry-After`; ele trata como falta de capacidade e desiste. Com o simulado sem esse header, 18 de 100 caíram. Com o header (como os provedores mandam), passou.
  - **Mastra:** o `maxRetries` do Agent é 0 por padrão. Com 30% de falhas, 5 de 30 caíram sem configurar.
- **Cold start** (importar o framework num processo Node novo): AI SDK ≈85 ms e 90 MB, Mastra ≈240 ms e 180 MB, LangChain ≈440 ms e 195 MB.
- **Traces:** os três chegam ao Langfuse, cada um com a sua cara: o AI SDK pelo `@ai-sdk/otel` (agente, passos, gerações), o Mastra pelo exporter próprio (passos do agente e processors) e o LangChain pelo `CallbackHandler` (grafo, middlewares, tools). O Langfuse v4 local não tem mais a API de leitura `/api/public/traces`: para conferir por script, use `/api/public/v2/observations`.
- **Limite do Go:** com vários testes em paralelo, o Go responde "Rate limit exceeded" e as chamadas levam 40 a 100 s (os frameworks repetem sozinhos). Não compare p95 de rodadas assim.
- **Crédito do OpenRouter:** sem `max_tokens`, o OpenRouter reserva crédito para o máximo do modelo a cada pedido em andamento, e com pouco saldo os pedidos paralelos falham.

**Custo:** com o GPT-OSS 120B, uma rodada do nível 2 com 50 exemplos nos três sai por cerca de US$ 0,008. O nível 3 com 6 perguntas sai por cerca de US$ 0,006. O nível 10 com o simulado não custa nada.

## Modelos de decisão (`/decisoes`)

![Decisões: Laya e Kev decidem 24 mensagens em poucos segundos enquanto o LLM leva mais de 40 s para 6; depois o placar e as probabilidades de cada motor numa mensagem](docs/clips/decisoes.gif)

No clipe: os quatro motores, uma corrida com 24 mensagens (Laya e Kev em velocidade real; a espera pelo LLM aparece acelerada 8×), o placar e o detalhe de uma mensagem, com a probabilidade que cada motor deu a cada opção. Vídeo com mais qualidade: [docs/clips/decisoes.mp4](docs/clips/decisoes.mp4).

Um **modelo de decisão** ("System One") não escreve texto. Ele recebe um estado (a mensagem) e perguntas fechadas, e devolve a probabilidade de cada resposta de uma vez. É a categoria que o [Jev](https://docs.typesafe.ai) da TypeSafe criou. A tela compara:

| Motor | Onde roda | Como sobe | Observação |
|---|---|---|---|
| [Laya](https://github.com/NandhaKishorM/laya) | local | `npm run laya` | Apache-2.0. Encoder multilíngue (mmBERT); português vai para o checkpoint multilíngue |
| [Kev 0.8B](https://github.com/jaredpalmer/kev) | local | `npm run kev` | Apache-2.0. Qwen3.5-0.8B com adaptador no estilo do Jev; MLX no Mac. `KEV_RUN=jaredpalmer/kev-4b` para o maior (pede 32 GB) |
| Jev | nuvem | `JEV_API_KEY` no `.env.local` | Fechado. Implementado e desligado sem chave. O OpenCode tem o `jev-1.13-free` (veja o `.env.example`) |
| LLM | nuvem | já configurado | O modelo do topo respondendo as mesmas perguntas com `Output.object` do AI SDK |

- **O conjunto:** 48 mensagens fictícias de alunos da Escola Online, escritas à mão, com gabarito (`src/core/decisions/triage.ts`). Algumas são ambíguas de propósito. As 4 perguntas: setor (`choice`), urgência (`score`), quer sair? (`noul`, sim/não) e sentimento (`choice`).
- **Corrida:** as mesmas mensagens em todos os motores ao mesmo tempo. Cada quadradinho é uma mensagem, e as 4 partes dele são as 4 perguntas: verde acertou, vermelho hachurado errou, anel âmbar iria para revisão. Antes da largada cada motor local recebe uma chamada de aquecimento, que fica fora da conta. O LLM grátis decide só as primeiras (6 por padrão), porque leva ~10 a 20 s por mensagem e tem limite por minuto.
- **Placar:** acerto (geral e por pergunta), Brier (erro das probabilidades: menor é melhor), p50/p95, decisões por segundo, quanto iria para revisão e o acerto só no que seria automático.
- **Revisão:** abaixo de 60% de confiança a resposta vai para uma pessoa (regra do lab, igual para todos). É o que mostra o valor da probabilidade: o Kev acerta pouco no geral, mas bem mais no que decidiria sozinho.
- **Detalhe:** clique num quadradinho (ou use "Uma mensagem") para ver as barras de cada opção, o gabarito, o tempo e os tokens de cada motor.
- **Como funciona:** Laya, Kev e Jev falam o mesmo protocolo (`POST /v1/systemone`), então um cliente só serve para os três (`src/core/decisions/systemone.ts`); muda a URL. O AI SDK tem o `experimental_decide` com o provider `@ai-sdk/typesafe-ai`, mas aqui o protocolo é chamado direto para não perder os campos extras de cada motor. Cada decisão vai para `ai_obs.decisions` (uma linha por pergunta, com o gabarito), para comparar por SQL depois.
- **Na primeira corrida (24 mensagens, Mac M5):** Laya ~110 ms por decisão e 59% de acerto; Kev ~200 ms e 69% (89% no que decidiria sozinho); LLM grátis ~12 s e 92 a 96%. A Laya foi mais de 100× mais rápida que o LLM. Sem treino nos nossos dados os modelos abertos erram mais que o LLM; o próximo passo natural é o fine-tune com o gabarito (os dois projetos têm receita para isso).

## Geração de imagem (`/imagens`)

![Imagens: o mesmo prompt gerado no Mac pelo FLUX.2 klein 4B (36 s) e no Pollinations (5 s), com tempo, passos e pico de memória de cada um](docs/clips/imagens.gif)

No clipe: os três geradores, uma das ideias prontas em formato paisagem, as duas imagens chegando (a espera aparece acelerada 8×) com os números de cada uma, e a imagem do Mac em tamanho grande. Vídeo com mais qualidade: [docs/clips/imagens.mp4](docs/clips/imagens.mp4).

Gerar imagem sem pagar. A tela manda o mesmo prompt para todos os geradores ao mesmo tempo e mostra lado a lado o resultado, o tempo e (no local) o pico de memória.

| Gerador | Onde roda | Como sobe | Observação |
|---|---|---|---|
| [FLUX.2 klein 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) via [mflux](https://github.com/filipstrand/mflux) | local (MLX) | `npm run imagem:preparar` uma vez, depois `npm run imagem` | Apache-2.0. Sem limite e nada sai da máquina. `IMAGEM_MODEL=z-image-turbo` troca pelo Z-Image-Turbo (Apache-2.0) |
| Cloudflare Workers AI | nuvem | `CLOUDFLARE_ACCOUNT_ID` e `CLOUDFLARE_API_TOKEN` no `.env.local` | FLUX.1 [schnell]. 10 mil neurons por dia grátis; passou do limite, a chamada falha em vez de cobrar. Implementado e desligado sem chave |
| [Pollinations](https://pollinations.ai) | nuvem | nada | Público e sem chave: 1 pedido a cada 15 s e marca d'água. Rápido, mas segue o prompt pior |

- **Usar:** escreva o prompt (ou clique numa ideia), escolha o formato e clique em **Gerar** (⌘↵). Semente vazia = aleatória; clique na semente de uma imagem para repetir a mesma composição. Clique na imagem para ver grande, ou em "baixar". Nada é gravado: recarregou a página, o histórico some.
- **Como funciona:** `scripts/imagem-server.py` é um servidor HTTP pequeno (só biblioteca padrão + mflux, rodado pelo `uv`). Ele carrega o modelo uma vez numa thread só (o MLX amarra o modelo à thread que o carregou) e atende os pedidos em fila, uma imagem por vez. O Next fala com ele e com as nuvens em `src/engines/images.ts`; a rota é `POST /api/images`, e `GET /api/images/engines` diz quem está pronto.
- **Por que `imagem:preparar`:** o modelo original ocupa 16 GB (klein) a 33 GB (Z-Image-Turbo) no disco, e o mflux só o comprime para 8 bits depois de carregar. Num Mac de 16 GB isso estoura a memória: a primeira imagem do Z-Image-Turbo levou 23 min, com pico de 25 GB e o resto no swap. Com a cópia já comprimida salva em `.image-models/` (fora do git), o modelo carrega em ~1 s. Depois de preparar, o original no cache do Hugging Face (`~/.cache/huggingface/hub`) pode ser apagado; o servidor não usa mais.
- **Medido num MacBook M5 de 16 GB, 1024×1024, com outros apps abertos:**

  | Modelo (8 bits) | Passos | Tempo por imagem | Pico de memória |
  |---|---|---|---|
  | FLUX.2 klein 4B (padrão) | 4 | 21 a 39 s | 8,3 GB |
  | Z-Image-Turbo 6B | 9 | 97 a 132 s | 10,9 GB |

  O Z-Image-Turbo tem foto um pouco mais realista, mas com 16 GB fica no limite da memória e leva 3 a 4 vezes mais. Com 32 GB ou mais, os dois andam bem mais rápido.
- **Outros modelos:** o mflux roda vários (`uvx --from mflux mflux-generate --help` lista). O servidor conhece `flux2-klein-4b` e `z-image-turbo`; para outro, acrescente um `elif` em `load_model()`.

## Modelos (gratuitos)

Teste feito em 25/11/2026 com `node scripts/bench-models.mjs http://localhost:3000`:

| Modelo | assistant-ui | ui-sdk | Obs. |
|---|---|---|---|
| `nvidia/nemotron-3.5-super-vl:free` (padrão) | ✅ 14 s | ✅ 3 s | mais rápido e certeiro |
| `nvidia/nemotron-3-ultra-550b-a55b:free` | ✅ 19 s | ✅ 6 s | |
| `baidu/ernie-5.5-flash-preview:free` | ✅ 7 s | ✅ 1 s | explora com runQuery antes |
| `openrouter/free` | ✅ 24 s | ⚠️ | roteador: modelo varia, errou SQL no ui-sdk |
| `google/gemma-4-31b-it:free` | — | — | limite de uso do provedor na hora do teste |
| `inclusionai/ling-3.2-flash:free` | — | — | saiu do catálogo do OpenRouter em 01/12/2026 (removido da lista) |

Modelos free têm limite de requisições e saem do ar com frequência. Rode o script de novo para atualizar a tabela.

### Fallback entre modelos grátis

Quando o modelo escolhido na barra lateral falha, o chat não quebra: o pedido vai para o OpenRouter com `models: [escolhido, reserva 1, reserva 2]`, e o próprio OpenRouter tenta o próximo da lista no mesmo pedido. O fallback acontece quando o modelo dá limite de uso (429), está fora do ar, o contexto não cabe ou a moderação barra. Quando outro modelo responde, a mensagem mostra em laranja quem respondeu, nos dois chats e no sandbox de `/prompts`. Na `/observabilidade`, cada passo já grava o modelo que respondeu de fato.

- **Reservas:** só modelos `:free`, na ordem de `FALLBACK_ORDER` em `src/core/fallback.ts` (Nemotron 3.5 Super VL, ERNIE 5.5 Flash, Nemotron 3 Ultra, Gemma 4 31B). Cair de um grátis para um pago seria cobrado no preço do pago.
- **Dois limites da API**, medidos em 01/12/2026: a lista aceita no máximo 3 modelos, e um id que não existe derruba o pedido inteiro com 400. Por isso a lista é conferida contra o catálogo público (`GET /api/v1/models`, guardado por 1 h) antes de ir. Se o modelo escolhido saiu do catálogo, o pedido já começa no primeiro reserva válido.
- **Teste:** com o Gemma 4 31B grátis dando 429, o pedido foi atendido pelo Nemotron 3.5 Super VL na tentativa 2, sem custo.
- **Desligar:** `OPENROUTER_FALLBACK=0` no `.env.local`. O `openrouter/free` não usa a lista, porque já sorteia entre os grátis sozinho.

## Segurança dos dados

- A IA usa o usuário `ai_reader` (readonly, só `SELECT` em `escola.*`, timeout de 20 s). Um `DROP` gerado pelo modelo é recusado pelo próprio ClickHouse.
- `runSelect` ainda filtra: só aceita um único `SELECT`/`WITH`.
- O painel do ui-sdk não aceita SQL: só opções de listas fechadas.
- A ponte do ui-sdk só permite `setValue`/`setChecked`/`toggle`; a barra lateral e o chat ficam fora do alcance do agente (`data-agent-hidden`).

## Mantendo este README

A skill `readme-showcase` (`.claude/skills/readme-showcase`) mostra ao agente como atualizar este README a cada commit com coisa nova e como gravar os clipes (`docs/clips`). A gravação usa Playwright, com um cursor desenhado e as esperas do modelo aceleradas, e o ffmpeg gera o MP4 e o GIF. Os roteiros de cada clipe ficam em `.claude/skills/readme-showcase/tours`, para regravar quando a tela mudar.
