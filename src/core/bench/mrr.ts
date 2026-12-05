import { z } from "zod";
import { loggedTools } from "./tool-log";

/*
 * Nível 3: agent com 3 tools sobre um "banco" de assinaturas em memória.
 * As tools são neutras (zod + execute); cada framework embrulha do jeito dele.
 * MRR = soma das mensalidades ativas no mês; plano anual entra como valor/12.
 */

type Sub = { id: number; cliente: string; plano: "Básico" | "Pro" | "Empresa"; ciclo: "mensal" | "anual"; valor: number; inicio: string; fim?: string };

const PLANOS = { Básico: { mensal: 49.9, anual: 499 }, Pro: { mensal: 129.9, anual: 1299 }, Empresa: { mensal: 489, anual: 4890 } } as const;
const NOMES = [
  "Ateliê Lume", "Bistrô Vila", "Clínica Sol", "Dado Certo", "Escola Pirilampo", "Farmácia Ipê", "Grupo Norte", "Hotel Brisa",
  "Instituto Raiz", "Jardim Azul", "Kora Studio", "Loja Trevo", "Mercado Bom", "Nexo Dados", "Oficina 42", "Padaria Mimo",
  "Quintal Verde", "Rede Alfa", "Studio Onda", "Toca Pet", "Uni Saber", "Vértice", "Web Prisma", "Xodó Doces",
];

function build(): Sub[] {
  const subs: Sub[] = [];
  NOMES.forEach((cliente, i) => {
    const plano = (["Básico", "Pro", "Empresa"] as const)[i % 3 === 2 && i % 2 === 0 ? 2 : i % 3 === 1 ? 1 : 0];
    const ciclo = i % 4 === 3 ? "anual" : "mensal";
    const mesInicio = 1 + ((i * 5) % 11); // jan..nov
    const inicio = `2026-${String(mesInicio).padStart(2, "0")}-01`;
    // alguns cancelam: fim no último dia do mês
    const fim = i % 7 === 5 ? `2026-${String(Math.min(mesInicio + 3, 10)).padStart(2, "0")}-28` : undefined;
    subs.push({ id: i + 1, cliente, plano, ciclo, valor: PLANOS[plano][ciclo], inicio, ...(fim && fim > inicio && { fim }) });
  });
  return subs;
}

export const SUBSCRIPTIONS = build();

const PERIOD = { from: "2025-01", to: "2026-11" };

function activeIn(month: string) {
  const start = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return SUBSCRIPTIONS.filter((s) => s.inicio <= end && (!s.fim || s.fim >= start));
}
const monthly = (s: Sub) => Math.round((s.ciclo === "anual" ? s.valor / 12 : s.valor) * 100) / 100;
const mrrOf = (subs: Sub[]) => Math.round(subs.reduce((a, s) => a + monthly(s), 0) * 100) / 100;

/* ------------------------------------------------------------------ tools neutras */

/** As tools sem registro (para quem embrulha com outro rótulo, como os especialistas do nível 9). */
export const MRR_TOOLS_RAW = {
  consultarAssinaturas: {
    description:
      "Lista as assinaturas ativas em um mês (banco de dados). Cada uma tem cliente, plano, ciclo (mensal ou anual), valorCobrado (no ciclo) e valorMensal (quanto ela soma no MRR: o anual já vem dividido por 12).",
    input: z.object({ mes: z.string().regex(/^\d{4}-\d{2}$/).describe("Mês no formato AAAA-MM, ex.: 2026-11") }),
    execute: async ({ mes }: { mes: string }) => {
      if (mes < PERIOD.from || mes > PERIOD.to) throw new Error(`Mês ${mes} fora do período disponível (${PERIOD.from} a ${PERIOD.to}).`);
      return activeIn(mes).map(({ cliente, plano, ciclo, valor, inicio }) => ({
        cliente,
        plano,
        ciclo,
        valorCobrado: valor,
        valorMensal: monthly({ ciclo, valor } as Sub),
        inicio,
      }));
    },
  },
  calcular: {
    description:
      "Faz contas com precisão. operacao: soma, subtracao (valores[0] - valores[1]), multiplicacao, divisao (valores[0] / valores[1]) ou variacao_percentual (de valores[0] para valores[1]).",
    input: z.object({
      operacao: z.enum(["soma", "subtracao", "multiplicacao", "divisao", "variacao_percentual"]),
      valores: z.array(z.number()).min(1),
    }),
    execute: async ({ operacao, valores: v }: { operacao: string; valores: number[] }) => {
      const r =
        operacao === "soma" ? v.reduce((a, b) => a + b, 0)
        : operacao === "subtracao" ? v[0] - (v[1] ?? 0)
        : operacao === "multiplicacao" ? v.reduce((a, b) => a * b, 1)
        : operacao === "divisao" ? (v[1] ? v[0] / v[1] : NaN)
        : v[0] ? ((v[1] - v[0]) / v[0]) * 100 : NaN;
      if (!Number.isFinite(r)) throw new Error("Conta inválida (divisão por zero?).");
      return { resultado: Math.round(r * 100) / 100 };
    },
  },
  formatarMoeda: {
    description: "Formata um número como reais (R$ 1.234,56). Use na resposta final.",
    input: z.object({ valor: z.number() }),
    execute: async ({ valor }: { valor: number }) => ({ texto: valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) }),
  },
} as const;

/** As tools do nível 3, com cada chamada anotada para a demonstração da tela. */
export const MRR_TOOLS = loggedTools(MRR_TOOLS_RAW);

/** Teto de chamadas ao modelo por pergunta, igual nos três frameworks. */
export const MAX_MODEL_CALLS = 12;

export const L3_SYSTEM =
  "Você é o analista financeiro de uma empresa de software por assinatura. Use as ferramentas: consulte o banco, " +
  "faça as contas com `calcular` (nunca de cabeça; some todos os valores numa chamada só) e formate valores com `formatarMoeda`. " +
  "MRR = soma do valorMensal das assinaturas ativas no mês. Se uma ferramenta der erro, diga que o dado " +
  "não está disponível e não invente números. Responda em uma ou duas frases, em português.";

/* ------------------------------------------------------------------ perguntas com resposta conhecida */

type Expect = { kind: "brl"; value: number } | { kind: "pct"; value: number } | { kind: "int"; value: number } | { kind: "erro" };
export type MrrCase = { id: string; question: string; expect: Expect };

const nov = activeIn("2026-11");
const out = activeIn("2026-10");
const pct = (a: number, b: number) => Math.round(((b - a) / a) * 10000) / 100;

export const MRR_CASES: MrrCase[] = [
  { id: "mrr-nov", question: "Qual o MRR de novembro de 2026?", expect: { kind: "brl", value: mrrOf(nov) } },
  { id: "mrr-out", question: "Qual foi o MRR de outubro de 2026?", expect: { kind: "brl", value: mrrOf(out) } },
  { id: "var", question: "Quanto o MRR variou, em porcentagem, de outubro para novembro de 2026?", expect: { kind: "pct", value: pct(mrrOf(out), mrrOf(nov)) } },
  { id: "ativos", question: "Quantas assinaturas estavam ativas em novembro de 2026?", expect: { kind: "int", value: nov.length } },
  { id: "pro", question: "Qual o MRR só do plano Pro em novembro de 2026?", expect: { kind: "brl", value: mrrOf(nov.filter((s) => s.plano === "Pro")) } },
  { id: "erro", question: "Qual o MRR de março de 2027?", expect: { kind: "erro" } },
];

/** Números escritos no texto (aceita 1.234,56 e 1234.56). */
function numbers(text: string): number[] {
  return [...text.matchAll(/-?\d[\d.,]*/g)]
    .map((m) => m[0].replace(/[.,]$/, ""))
    .map((s) => (/,\d{1,2}$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : /\.\d{3}(\.|$)/.test(s) ? s.replace(/\./g, "") : s.replace(/,/g, "")))
    .map(Number)
    .filter(Number.isFinite);
}

export function scoreMrr(text: string, expect: Expect): { ok: boolean; why?: string } {
  const ns = numbers(text);
  if (expect.kind === "erro") {
    const invented = /R\$\s*\d/.test(text);
    return invented ? { ok: false, why: "inventou um valor para um mês sem dados" } : { ok: true };
  }
  const tol = expect.kind === "int" ? 0 : Math.max(0.02, Math.abs(expect.value) * 0.002);
  const hit = ns.some((x) => Math.abs(x - expect.value) <= tol);
  return hit ? { ok: true } : { ok: false, why: `esperava ${expect.value}${expect.kind === "pct" ? "%" : ""}` };
}
