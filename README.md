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
