# AI Lab

Bancada para testar frameworks de IA lado a lado: **geração de interface no front** e **bibliotecas de agente no backend**.
Todos os experimentos usam a mesma base (ClickHouse com dados fictícios da "Escola Online") e o mesmo provedor (OpenRouter, modelos gratuitos).

![Demonstração do AI Lab: no assistant-ui o chat gera um gráfico da receita; no ui-sdk o agente ajusta os controles do painel](docs/demo.gif)

Na demonstração: a home, o **assistant-ui** respondendo "Como evoluiu a receita mês a mês?" com gráfico e KPIs gerados pela IA, e o **ui-sdk** com o agente mudando métrica, agrupamento, tipo de gráfico e tabela do painel a partir de um pedido em texto. As esperas pelo modelo gratuito aparecem aceleradas 8×. Versão em vídeo, com mais qualidade: [docs/demo.mp4](docs/demo.mp4).

## Rodando

```bash
docker compose up -d          # ClickHouse + seed (~5,6 milhões de linhas, ~30 s na primeira vez)
cp .env.example .env.local    # e preencha OPENROUTER_API_KEY
npm install
npm run dev                   # http://localhost:3000
```

ClickHouse Play (SQL no navegador): http://localhost:8123/play (usuário `ai_reader` / senha `ai_reader`).
Para recriar a base do zero: `docker compose down -v && docker compose up -d`.

> Já tinha o ClickHouse rodando antes da observabilidade e dos prompts? Crie as tabelas novas sem apagar nada:
> `for f in clickhouse/init/0{4,5}-*.sql; do docker exec -i ai-lab-clickhouse clickhouse-client --user admin --password admin --multiquery < $f; done`

## Experimentos de front

| Rota | Biblioteca | Ideia |
|---|---|---|
| `/assistant-ui` | [assistant-ui](https://www.assistant-ui.com) | **Chat gera a interface.** O modelo escolhe ferramentas (`showChart`, `showKpis`, `showTable`, `runQuery`) e cada resultado vira um componente React dentro da conversa. |
| `/ui-sdk` | [ui-sdk](https://ui-sdk.dev) | **Agente opera a interface.** O painel já existe, feito com componentes ui-sdk. O modelo lê e mexe nos controles pela ponte de agente (`snapshot` / `act` / `query`), e o painel busca os dados sozinho. Se você mexer à mão, o agente fica sabendo na próxima mensagem. |

Os dois usam os mesmos componentes visuais (`src/components/genui`), então a comparação é sobre a **forma de integrar a IA**, não sobre o visual.

## Engines de backend (troca por flag)

Toda conversa passa por **uma rota**, `POST /api/chat`, que recebe `{ scenario, engine, model, messages }`.

- `engine` vem do seletor no topo da tela. Sem ele, vale `AI_ENGINE` do `.env.local`, e depois o padrão `ai-sdk`.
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

![Observabilidade: KPIs de tokens e custo, troca do modelo de referência para GPT-5, lista de execuções e a linha do tempo de uma execução com a entrada e a saída de cada ferramenta](docs/clips/observabilidade.gif)

No clipe: os números do dia, o custo recalculado para outro modelo pago, as execuções (inclusive as do sandbox, com a versão do prompt) e o detalhe de uma execução, com a linha do tempo dos passos e o que cada ferramenta recebeu e devolveu. Vídeo com mais qualidade: [docs/clips/observabilidade.mp4](docs/clips/observabilidade.mp4).

Cada chamada ao modelo fica registrada: tokens, custo, tempo de cada passo e o que cada ferramenta fez. Tudo usa o sistema de **telemetria do AI SDK 7** (`telemetry.integrations`), sem SDK de terceiros.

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

## Modelos (gratuitos)

Teste feito em 25/11/2026 com `node scripts/bench-models.mjs http://localhost:3000`:

| Modelo | assistant-ui | ui-sdk | Obs. |
|---|---|---|---|
| `nvidia/nemotron-3.5-super-vl:free` (padrão) | ✅ 14 s | ✅ 3 s | mais rápido e certeiro |
| `nvidia/nemotron-3-ultra-550b-a55b:free` | ✅ 19 s | ✅ 6 s | |
| `baidu/ernie-5.5-flash-preview:free` | ✅ 7 s | ✅ 1 s | explora com runQuery antes |
| `openrouter/free` | ✅ 24 s | ⚠️ | roteador: modelo varia, errou SQL no ui-sdk |
| `google/gemma-4-31b-it:free` | — | — | limite de uso do provedor na hora do teste |
| `inclusionai/ling-3.2-flash:free` | — | — | limite de uso do provedor na hora do teste |

Modelos free têm limite de requisições e saem do ar com frequência. Rode o script de novo para atualizar a tabela.

## Segurança dos dados

- A IA usa o usuário `ai_reader` (readonly, só `SELECT` em `escola.*`, timeout de 20 s). Um `DROP` gerado pelo modelo é recusado pelo próprio ClickHouse.
- `runSelect` ainda filtra: só aceita um único `SELECT`/`WITH`.
- O painel do ui-sdk não aceita SQL: só opções de listas fechadas.
- A ponte do ui-sdk só permite `setValue`/`setChecked`/`toggle`; o header e o chat ficam fora do alcance do agente (`data-agent-hidden`).

## Mantendo este README

A skill `readme-showcase` (`.claude/skills/readme-showcase`) mostra ao agente como atualizar este README a cada commit com coisa nova e como gravar os clipes (`docs/clips`). A gravação usa Playwright, com um cursor desenhado e as esperas do modelo aceleradas, e o ffmpeg gera o MP4 e o GIF. Os roteiros de cada clipe ficam em `.claude/skills/readme-showcase/tours`, para regravar quando a tela mudar.
