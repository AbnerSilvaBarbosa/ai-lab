---
name: readme-showcase
description: Mantém o README do AI Lab em dia e com vídeo. Use SEMPRE antes de commitar algo novo neste repo (tela, rota, engine, ferramenta, registro, comando, variável de ambiente ou mudança visível), e também quando pedirem para atualizar o README, documentar uma feature, ou gravar vídeo, clipe, GIF ou demo de uma tela. Revisa o que mudou, atualiza as seções do README, grava clipes com Playwright (cursor desenhado, espera do modelo acelerada) e gera MP4 + GIF em docs/clips com ffmpeg.
---

# README com vídeo (AI Lab)

O README é a vitrine do lab: quem abre o repositório precisa entender **o que existe, como rodar e ver funcionando** sem rodar nada. Cada commit que traz algo novo atualiza o texto e, se a mudança aparece na tela, traz um clipe.

## 1. Ver o que muda

```bash
git status --short && git diff --stat HEAD   # inclui o que ainda não está no stage
```

Classifique cada mudança:

| Tipo | README | Clipe |
|---|---|---|
| Tela ou rota nova, comportamento visível novo | seção nova ou atualizada | **sim**, um por tela/ideia |
| Mudança visual numa tela que já tem clipe | revise o texto | **regrave** o clipe dela (roteiro em `tours/`) |
| Engine, ferramenta, registro, integração | seção e/ou tabela | só se der para ver na tela |
| Comando, serviço Docker, variável de ambiente | "Rodando" + `.env.example` | não |
| Correção, refactor, lint | nada (diga isso ao usuário) | não |

## 2. Atualizar o texto

Estrutura atual do `README.md` (mantenha a ordem; crie seções no mesmo estilo):

1. Título, 2 linhas de resumo, **GIF principal** (`docs/demo.gif`) e a legenda dele
2. `## Rodando`: comandos, portas, logins locais
3. `## Experimentos de front`: tabela de rotas
4. `## Engines de backend`
5. Uma `## <Feature> (\`/rota\`)` por tela grande (Observabilidade, Prompts, ...), **com o clipe logo abaixo do título**
6. `## Modelos` e `## Segurança dos dados`

Regras:
- Português do Brasil, frases curtas, tom de explicação para um colega. Nada de marketing ("poderoso", "incrível").
- Comece cada seção dizendo **o que é e onde fica** (rota), depois **como usar**, depois **como funciona** (arquivos, tabelas, libs) e **o que configurar**.
- Todo comando, caminho, rota e variável citada precisa existir. Confira com `ls`/`grep` antes de escrever.
- Variável nova vai também no `.env.example`, **sem valor real**. Nunca escreva chave, token ou senha que não seja de dev local.
- Atualize a tabela de rotas e o "Rodando" quando surgir rota, serviço ou comando novo.

## 3. Gravar o clipe

### Preparar (uma vez por máquina)
```bash
npm --prefix .claude/skills/readme-showcase/scripts install     # playwright-core 1.56.1
npx playwright-core@1.56.1 install chromium                      # só se o gravador reclamar
which ffmpeg ffprobe                                             # brew install ffmpeg
```

### App rodando
O gravador usa `http://localhost:3210` (ou `BASE_URL`). Se não responder, suba em background: `npm run dev -- --port 3210` (e `docker compose up -d` para o ClickHouse). Abra cada rota uma vez antes de gravar, para o Turbopack compilar e o clipe não começar com tela branca.

### Roteiro
Roteiros prontos ficam em `tours/` (um por clipe do README). Para uma tela nova, copie o mais parecido e ajuste. API do gravador (`scripts/recorder.mjs`):

```js
import { startRecording } from "../scripts/recorder.mjs";
const rec = await startRecording({ out: process.argv[2] ?? "/tmp/readme-showcase/minha-tela" });
const { page, pause } = rec;
await rec.goto("/minha-rota");                 // 1ª chamada marca o início do clipe
await rec.moveTo(locator); await rec.click(locator); await rec.type(locator, "texto");
await rec.reveal(locator, "start");            // rolagem suave até o elemento
await rec.sweep(grafico);                      // passa o mouse pelo gráfico (tooltips)
rec.waitStart(); /* espera o modelo */ rec.waitEnd();   // trecho sai acelerado
await rec.waitStable(() => page.locator("main").innerText());  // texto parou de chegar
await rec.finish();                            // raw.webm + marks.json
```

Como fazer um bom clipe:
- **Uma ideia por clipe**, de 20 a 45 s no resultado final. Mostre: onde fica → a ação principal → o resultado.
- Seletores por papel e nome (`getByRole("button", { name: "Rodar" })`), como um usuário veria. Os `<details>` usam `locator("summary", { hasText })`.
- Movimentos com o cursor, pausas de 0,5 a 1 s entre ações e de 2 s no resultado final.
- Toda espera pelo modelo entre `waitStart()` e `waitEnd()`. Antes de esperar, **role até onde a resposta vai aparecer**, para o trecho acelerado mostrar algo acontecendo.
- Grave com dados reais, sem salvar ou publicar nada que mude o estado do lab (versões, rótulos), a menos que o clipe seja sobre isso. Nesse caso, desfaça depois.
- Nunca mostre `.env.local`, chaves de API ou telas de configuração de conta. Login de dev local (Langfuse, ClickHouse) pode aparecer.
- O roteiro falhou no meio? Rode de novo sem filtrar a saída (`2>&1 | tail` esconde o erro) e corrija o seletor.

### Editar e conferir
```bash
S=.claude/skills/readme-showcase/scripts
node .claude/skills/readme-showcase/tours/<slug>.mjs /tmp/rs/<slug>
node $S/edit.mjs /tmp/rs/<slug> docs/clips/<slug> [--speed 8]   # → .mp4 + .gif
node $S/frames.mjs docs/clips/<slug>.mp4 8 --out /tmp/rs/<slug>-frames.png
```
- `edit.mjs` corta o início e o fim, acelera as esperas (com o selo "N× mais rápido"), gera o MP4 (H.264) e o GIF. Se o GIF passar de 8 MB, ele reduz sozinho. Espera muito longa (> 60 s)? Use `--speed 12`. O selo diz "esperando o modelo gratuito"; para outro texto, passe `--note "esperando o modelo"`.
- **Olhe a grade de quadros** (`Read` no PNG) antes de usar o clipe. Confira se tem tela branca, elemento cortado, trecho acelerado sem nada acontecendo ou final cortado. Para ver um momento exato: `ffmpeg -ss <s> -i clip.mp4 -frames:v 1 x.png`.
- Limites: GIF ≤ 8 MB e MP4 ≤ 10 MB (o GitHub recusa arquivos acima de 100 MB, e GIFs grandes deixam o README lento).

## 4. Colocar no README

Logo abaixo do título da seção:

```md
![<o que acontece no clipe, em uma frase>](docs/clips/<slug>.gif)

<Uma linha dizendo o que o clipe mostra.> Esperas do modelo aceleradas N×. Vídeo com mais qualidade: [docs/clips/<slug>.mp4](docs/clips/<slug>.mp4).
```

- O `alt` descreve o conteúdo, não "gif" nem "demo".
- `docs/demo.gif` é o tour geral do topo. Só regrave quando a home ou os dois experimentos principais mudarem bastante.
- Clipe que perdeu o sentido (tela removida)? Apague o `.gif`/`.mp4` e o roteiro.

## 5. Antes do commit

1. `npm run lint` e `npx tsc --noEmit` se mexeu em código.
2. Procure segredos no que vai entrar:
   ```bash
   git add -A && for k in OPENROUTER_API_KEY PROMPTLAYER_API_KEY BRAINTRUST_API_KEY; do v=$(grep "^$k=" .env.local | cut -d= -f2-); [ -n "$v" ] && git diff --cached | grep -qF "$v" && echo "VAZOU: $k"; done
   ```
3. O código, o README e os clipes da mesma feature vão no **mesmo commit**, com uma mensagem que diga o que mudou.
4. Só faça commit ou push quando o usuário pedir. Ao terminar, diga o que mudou no README e quais clipes foram gravados ou regravados, com o tamanho de cada um.
