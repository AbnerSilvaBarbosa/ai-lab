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

# opcional, para /decisoes (precisa de uv: https://docs.astral.sh/uv/)
npm run laya                  # Laya em http://127.0.0.1:8010 (baixa ~1,3 GB na 1ª vez)
npm run kev                   # Kev 0.8B em http://127.0.0.1:8009 (clona o repo e baixa ~2 GB na 1ª vez)

# opcional, para /imagens (também com uv; Mac com Apple Silicon)
npm run imagem:preparar       # 1ª vez: baixa o FLUX.2 klein 4B (~16 GB) e salva comprimido em .image-models/ (8 GB)
npm run imagem                # servidor de imagem em http://127.0.0.1:8011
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

Quando o modelo escolhido no header falha, o chat não quebra: o pedido vai para o OpenRouter com `models: [escolhido, reserva 1, reserva 2]`, e o próprio OpenRouter tenta o próximo da lista no mesmo pedido. O fallback acontece quando o modelo dá limite de uso (429), está fora do ar, o contexto não cabe ou a moderação barra. Quando outro modelo responde, a mensagem mostra em laranja quem respondeu, nos dois chats e no sandbox de `/prompts`. Na `/observabilidade`, cada passo já grava o modelo que respondeu de fato.

- **Reservas:** só modelos `:free`, na ordem de `FALLBACK_ORDER` em `src/core/fallback.ts` (Nemotron 3.5 Super VL, ERNIE 5.5 Flash, Nemotron 3 Ultra, Gemma 4 31B). Cair de um grátis para um pago seria cobrado no preço do pago.
- **Dois limites da API**, medidos em 01/12/2026: a lista aceita no máximo 3 modelos, e um id que não existe derruba o pedido inteiro com 400. Por isso a lista é conferida contra o catálogo público (`GET /api/v1/models`, guardado por 1 h) antes de ir. Se o modelo escolhido saiu do catálogo, o pedido já começa no primeiro reserva válido.
- **Teste:** com o Gemma 4 31B grátis dando 429, o pedido foi atendido pelo Nemotron 3.5 Super VL na tentativa 2, sem custo.
- **Desligar:** `OPENROUTER_FALLBACK=0` no `.env.local`. O `openrouter/free` não usa a lista, porque já sorteia entre os grátis sozinho.

## Segurança dos dados

- A IA usa o usuário `ai_reader` (readonly, só `SELECT` em `escola.*`, timeout de 20 s). Um `DROP` gerado pelo modelo é recusado pelo próprio ClickHouse.
- `runSelect` ainda filtra: só aceita um único `SELECT`/`WITH`.
- O painel do ui-sdk não aceita SQL: só opções de listas fechadas.
- A ponte do ui-sdk só permite `setValue`/`setChecked`/`toggle`; o header e o chat ficam fora do alcance do agente (`data-agent-hidden`).

## Mantendo este README

A skill `readme-showcase` (`.claude/skills/readme-showcase`) mostra ao agente como atualizar este README a cada commit com coisa nova e como gravar os clipes (`docs/clips`). A gravação usa Playwright, com um cursor desenhado e as esperas do modelo aceleradas, e o ffmpeg gera o MP4 e o GIF. Os roteiros de cada clipe ficam em `.claude/skills/readme-showcase/tours`, para regravar quando a tela mudar.
