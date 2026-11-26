import "server-only";
import { agentTools } from "@ui-sdk/core/agent";
import { getSchemaForPrompt } from "@/core/data/schema";
import { runQuery, showChart, showKpis, showTable } from "@/core/tools/data-tools";
import { browserTool, type ToolDef } from "@/core/tools/types";
import { CATEGORIAS, CONTROL_LABELS, DIMENSOES, GRAFICOS, METRICAS, PERIODOS } from "@/core/dashboard/spec";

/*
 * Um cenário = prompt (template versionável) + ferramentas de um experimento.
 * É neutro: qualquer engine (AI SDK, LangChain, ...) consegue rodar.
 *
 * O prompt é um TEMPLATE com variáveis ({{hoje}}, {{banco}}, {{controles}}).
 * O texto abaixo é a versão do código (v1): ela semeia o registro de prompts
 * (src/core/prompts) e é a reserva se o banco estiver fora do ar.
 */
export type Scenario = {
  id: ScenarioId;
  /** Nome para a tela de prompts. */
  label: string;
  defaultTemplate: string;
  /** Valores das variáveis do template, calculados na hora (data, schema do banco...). */
  variables: () => Promise<Record<string, string>>;
  tools: ToolDef[];
};

export type ScenarioId = "analyst" | "ui-driver";

/** Variáveis que os templates podem usar, com explicação para a tela. */
export const PROMPT_VARIABLES: Record<string, string> = {
  hoje: "Data de hoje (AAAA-MM-DD).",
  banco: "Schema do ClickHouse (tabelas, colunas, relacionamentos) e as regras de SQL.",
  controles: "Controles do painel do ui-sdk e as opções de cada um.",
};

async function databaseContext() {
  const schema = await getSchemaForPrompt();
  return `## Banco de dados (ClickHouse, database "escola")
${schema}

Relacionamentos: matriculas.aluno_id -> alunos.aluno_id; matriculas.curso_id -> cursos.curso_id;
avaliacoes.matricula_id -> matriculas.matricula_id; eventos_aula.matricula_id -> matriculas.matricula_id.
"Receita" = sum(valor_pago) de matrículas com status != 'reembolsado'.

## Regras de SQL (ClickHouse)
- Sempre qualifique as tabelas: escola.matriculas, escola.cursos etc.
- Use aliases simples em snake_case.
- Datas: toStartOfMonth(data_matricula) AS mes; para rótulo use formatDateTime(mes, '%Y-%m').
- Arredonde com round(x, 2). Percentuais em 0-100. Ordene (ORDER BY) e use LIMIT em rankings.
- Se uma ferramenta devolver erro, leia a mensagem, corrija o SQL e tente de novo.`;
}

const list = (opts: readonly { label: string }[]) => opts.map((o) => `"${o.label}"`).join(", ");

function panelControls() {
  return `- "${CONTROL_LABELS.metrica}": ${list(METRICAS)}
- "${CONTROL_LABELS.dimensao}": ${list(DIMENSOES)}
- "${CONTROL_LABELS.categoria}": ${list(CATEGORIAS)}
- "${CONTROL_LABELS.periodo}": ${list(PERIODOS)}
- "${CONTROL_LABELS.grafico}": ${list(GRAFICOS)}
- "${CONTROL_LABELS.mostrarTabela}": switch (setChecked true/false)`;
}

async function variables() {
  return {
    hoje: new Date().toISOString().slice(0, 10),
    banco: await databaseContext(),
    controles: panelControls(),
  };
}

const HEADER = `Você é um analista de dados da "Escola Online", uma plataforma brasileira de cursos online.
Responda sempre em português do Brasil. Hoje é {{hoje}}.`;

/** Experimento assistant-ui: o modelo GERA a interface dentro do chat. */
const analyst: Scenario = {
  id: "analyst",
  label: "assistant-ui · analista",
  tools: [runQuery, showChart, showKpis, showTable] as ToolDef[],
  variables,
  defaultTemplate: `${HEADER}

{{banco}}

## Como responder
1. Se tiver dúvida sobre valores ou formato dos dados, use runQuery primeiro para explorar.
2. PREFIRA responder visualmente:
   - showKpis para números de destaque (totais, médias, taxas);
   - showChart para tendências (line/area por mês/semana) e comparações (bar); pie só com até 6 categorias;
   - showTable para rankings e listas.
   Use em xKey/series/items/columns exatamente os aliases do SQL.
   Combine várias ferramentas quando pedirem um "painel" ou "visão geral".
3. Depois das visualizações, escreva 2 a 4 frases com os insights. Não repita a tabela inteira.`,
};

/** Experimento ui-sdk: o modelo OPERA um painel que já existe, pela ponte de agente. */
const uiDriver: Scenario = {
  id: "ui-driver",
  label: "ui-sdk · operador do painel",
  tools: [runQuery as ToolDef, ...agentTools.map(browserTool)],
  variables,
  defaultTemplate: `${HEADER}

Você está ao lado de um PAINEL de dados já pronto na tela. Você não desenha gráficos:
você mexe nos controles do painel (componentes ui-sdk) com as ferramentas snapshot, act e query,
e o painel busca os dados e redesenha sozinho.

## Controles do painel (encontre pelo rótulo)
{{controles}}

## Como trabalhar
1. Para mudar a visualização, faça TUDO em UMA chamada act com vários steps, por exemplo:
   {"steps":[{"ref":"Métrica","action":"setValue","args":["Receita"]},{"ref":"Agrupar por","action":"setValue","args":["Categoria"]}]}
2. Escolha um tipo de gráfico coerente: Linha/Área para Mês e Semana; Barras para categorias; Pizza só com poucas fatias.
3. Use snapshot só se precisar ler o estado atual. O resultado do act já devolve os valores.
4. Para comentar números exatos, use runQuery (o painel não te devolve os dados).
5. Termine com 1 a 3 frases dizendo o que você mostrou e o principal insight.
6. Se a pergunta não couber nos controles do painel, responda com runQuery e explique em texto.

{{banco}}`,
};

const scenarios: Record<ScenarioId, Scenario> = { analyst, "ui-driver": uiDriver };
export const SCENARIOS = Object.values(scenarios);

export function getScenario(id: unknown): Scenario {
  return scenarios[id as ScenarioId] ?? analyst;
}
