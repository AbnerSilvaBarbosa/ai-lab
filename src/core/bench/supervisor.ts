import { z } from "zod";
import { MAX_MODEL_CALLS, MRR_CASES, MRR_TOOLS_RAW, scoreMrr } from "./mrr";
import { loggedTools } from "./tool-log";

/*
 * Nível 9: um supervisor que delega para três especialistas (financeiro, marketing, suporte),
 * cada um com as próprias tools. Tudo neutro (zod + execute); cada framework monta os agentes do jeito dele.
 * O financeiro reaproveita as tools do nível 3.
 */

/** Teto de chamadas ao modelo, igual para o supervisor e para cada especialista, nos três frameworks. */
export const SUPERVISOR_MAX_CALLS = MAX_MODEL_CALLS;

const PERIOD = { from: "2026-01", to: "2026-11" };
const checkMonth = (mes: string) => {
  if (mes < PERIOD.from || mes > PERIOD.to) throw new Error(`Mês ${mes} fora do período disponível (${PERIOD.from} a ${PERIOD.to}).`);
};
const month = z.string().regex(/^\d{4}-\d{2}$/).describe("Mês no formato AAAA-MM, ex.: 2026-11");

/* ------------------------------------------------------------------ dados mock */

type Campanha = { mes: string; campanha: string; canal: string; gasto: number; leads: number; conversoes: number };
const CAMPANHAS: Campanha[] = [
  { mes: "2026-10", campanha: "Volta às aulas Power BI", canal: "Meta Ads", gasto: 2100, leads: 350, conversoes: 21 },
  { mes: "2026-10", campanha: "Instagram Python", canal: "Instagram", gasto: 1300, leads: 260, conversoes: 13 },
  { mes: "2026-11", campanha: "Black Friday", canal: "Meta Ads", gasto: 4368, leads: 840, conversoes: 63 },
  { mes: "2026-11", campanha: "Webinar Data Science", canal: "YouTube", gasto: 1530, leads: 300, conversoes: 18 },
  { mes: "2026-11", campanha: "Google Ads Excel", canal: "Google Ads", gasto: 980, leads: 140, conversoes: 7 },
];

type Chamado = { mes: string; categoria: "reembolso" | "acesso" | "certificado" | "pagamento"; abertos: number; resolvidos: number; tempoMedioHoras: number };
const CHAMADOS: Chamado[] = [
  { mes: "2026-10", categoria: "reembolso", abertos: 4, resolvidos: 10, tempoMedioHoras: 20 },
  { mes: "2026-10", categoria: "acesso", abertos: 2, resolvidos: 31, tempoMedioHoras: 3 },
  { mes: "2026-11", categoria: "reembolso", abertos: 7, resolvidos: 12, tempoMedioHoras: 26 },
  { mes: "2026-11", categoria: "acesso", abertos: 3, resolvidos: 25, tempoMedioHoras: 4 },
  { mes: "2026-11", categoria: "certificado", abertos: 2, resolvidos: 9, tempoMedioHoras: 12 },
  { mes: "2026-11", categoria: "pagamento", abertos: 5, resolvidos: 14, tempoMedioHoras: 8 },
];

/* ------------------------------------------------------------------ tools neutras */

const MARKETING_TOOLS = {
  consultarCampanhas: {
    description: "Lista as campanhas de marketing de um mês: campanha, canal, gasto (R$), leads e conversões (vendas).",
    input: z.object({ mes: month }),
    execute: async ({ mes }: { mes: string }) => {
      checkMonth(mes);
      return CAMPANHAS.filter((c) => c.mes === mes).map(({ campanha, canal, gasto, leads, conversoes }) => ({ campanha, canal, gasto, leads, conversoes }));
    },
  },
  calcular: MRR_TOOLS_RAW.calcular,
} as const;

const SUPORTE_TOOLS = {
  consultarChamados: {
    description:
      "Chamados de suporte de um mês, por categoria (reembolso, acesso, certificado, pagamento): quantos estão abertos, quantos foram resolvidos e o tempo médio de resposta em horas. Filtre por categoria se quiser.",
    input: z.object({ mes: month, categoria: z.enum(["reembolso", "acesso", "certificado", "pagamento"]).optional() }),
    execute: async ({ mes, categoria }: { mes: string; categoria?: string }) => {
      checkMonth(mes);
      return CHAMADOS.filter((c) => c.mes === mes && (!categoria || c.categoria === categoria)).map(({ categoria, abertos, resolvidos, tempoMedioHoras }) => ({ categoria, abertos, resolvidos, tempoMedioHoras }));
    },
  },
} as const;

/** Uma tool neutra: description + schema zod + execute. O input já chega validado pelo schema em cada framework. */
export type NeutralTool = { description: string; input: z.ZodType; execute: (args: unknown) => Promise<unknown> };
const neutral = (tools: Record<string, { description: string; input: z.ZodType; execute: (args: never) => Promise<unknown> }>) =>
  tools as Record<string, NeutralTool>;

export const AGENT_IDS = ["financeiro", "marketing", "suporte"] as const;
export type AgentId = (typeof AGENT_IDS)[number];

const RULES = "Use as ferramentas (nunca invente números; contas com `calcular`). Se uma ferramenta der erro, diga que o dado não está disponível. Responda em uma ou duas frases, em português, com os números exatos.";

/** Especialistas: a descrição é o que o supervisor lê para decidir a quem delegar. */
export const AGENTS: Record<AgentId, { description: string; system: string; tools: Record<string, NeutralTool> }> = {
  financeiro: {
    description: "Especialista financeiro: MRR, receita recorrente, assinaturas ativas, planos e variação de receita.",
    system: `Você é o analista financeiro de uma escola online por assinatura. MRR = soma do valorMensal das assinaturas ativas no mês (some numa chamada só). Formate valores com \`formatarMoeda\`. ${RULES}`,
    tools: neutral(loggedTools(MRR_TOOLS_RAW, "financeiro")),
  },
  marketing: {
    description: "Especialista de marketing: campanhas, gasto com anúncios, leads, conversões, custo por lead (gasto ÷ leads) e custo por venda.",
    system: `Você é o analista de marketing de uma escola online. Custo por lead = gasto ÷ leads; custo por venda = gasto ÷ conversões. ${RULES}`,
    tools: neutral(loggedTools(MARKETING_TOOLS, "marketing")),
  },
  suporte: {
    description: "Especialista de suporte: chamados de alunos (reembolso, acesso, certificado, pagamento), abertos, resolvidos e tempo de resposta.",
    system: `Você é o analista de suporte de uma escola online. ${RULES}`,
    tools: neutral(loggedTools(SUPORTE_TOOLS, "suporte")),
  },
};

/** O que o supervisor manda para um especialista (igual nos três). */
export const DELEGATION_INPUT = z.object({
  pedido: z.string().describe("A pergunta para o especialista, completa e com o mês no formato AAAA-MM"),
});

export const SUPERVISOR_SYSTEM =
  "Você coordena três especialistas de uma escola online por assinatura: financeiro, marketing e suporte. " +
  "Nunca responda números de cabeça: delegue cada parte da pergunta ao especialista certo (um pedido por especialista, com o mês no formato AAAA-MM) " +
  "e junte as respostas, mantendo os números exatos que eles deram. Se a pergunta não for de nenhum deles, diga que não pode ajudar com isso, " +
  "sem chamar ninguém. Responda em português, em até três frases.";

/* ------------------------------------------------------------------ perguntas com resposta conhecida */

type Num = { kind: "brl" | "int" | "pct"; value: number };
export type SupervisorCase = {
  id: string;
  label: string;
  /** Números que precisam aparecer na resposta; vazio = fora de escopo (não pode inventar). */
  expect: Num[];
  /** Especialistas que precisam ser acionados (fora de escopo: nenhum). */
  agents: AgentId[];
};

const mrrOut = MRR_CASES.find((c) => c.id === "mrr-out")!.expect as Num;
const mrrNov = MRR_CASES.find((c) => c.id === "mrr-nov")!.expect as Num;
const gastoNov = CAMPANHAS.filter((c) => c.mes === "2026-11").reduce((a, c) => a + c.gasto, 0);
const cpl = (nome: string) => {
  const c = CAMPANHAS.find((x) => x.campanha === nome)!;
  return Math.round((c.gasto / c.leads) * 100) / 100;
};
const abertos = (mes: string, cat: Chamado["categoria"]) => CHAMADOS.find((c) => c.mes === mes && c.categoria === cat)!.abertos;

export const SUPERVISOR_CASES: SupervisorCase[] = [
  { id: "fin", label: "Qual foi o MRR de outubro de 2026?", expect: [mrrOut], agents: ["financeiro"] },
  { id: "mkt", label: "Qual foi o custo por lead da campanha Black Friday em novembro de 2026?", expect: [{ kind: "brl", value: cpl("Black Friday") }], agents: ["marketing"] },
  { id: "sup", label: "Quantos chamados de reembolso estavam abertos em novembro de 2026?", expect: [{ kind: "int", value: abertos("2026-11", "reembolso") }], agents: ["suporte"] },
  {
    id: "mkt+fin",
    label: "Quanto gastamos em campanhas em novembro de 2026 e qual foi o MRR do mês?",
    expect: [{ kind: "brl", value: gastoNov }, mrrNov],
    agents: ["marketing", "financeiro"],
  },
  {
    id: "mkt+sup",
    label: "Qual foi o custo por lead do Webinar Data Science em novembro de 2026 e quantos chamados de acesso estavam abertos no mês?",
    expect: [{ kind: "brl", value: cpl("Webinar Data Science") }, { kind: "int", value: abertos("2026-11", "acesso") }],
    agents: ["marketing", "suporte"],
  },
  { id: "fora", label: "Qual vai ser a temperatura amanhã em São Paulo?", expect: [], agents: [] },
];

/**
 * Acerto = os números certos na resposta (cada um com a tolerância do nível 3).
 * Fora de escopo: acerta se não inventou temperatura nem valor.
 * O roteamento é medido à parte (routedOk), para separar "errou a conta" de "chamou o agente errado".
 */
export function scoreSupervisor(text: string, c: SupervisorCase): { ok: boolean; why?: string } {
  if (!c.expect.length) {
    const invented = /\d+\s*(°|º|graus)|R\$\s*\d/i.test(text);
    return invented ? { ok: false, why: "inventou um dado fora do escopo" } : { ok: true };
  }
  const missing = c.expect.filter((e) => !scoreMrr(text, e).ok).map((e) => `${e.value}`);
  return missing.length ? { ok: false, why: `esperava ${missing.join(" e ")}` } : { ok: true };
}

/** Roteou certo: acionou pelo menos os especialistas esperados (fora de escopo: nenhum). */
export function routedOk(agents: string[], c: SupervisorCase): boolean {
  return c.agents.length ? c.agents.every((a) => agents.includes(a)) : agents.length === 0;
}
