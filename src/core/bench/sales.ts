import { z } from "zod";

/*
 * Nível 2: linha de venda em texto livre → JSON. 50 exemplos com resposta conhecida.
 * As linhas imitam o que chega de verdade: abreviações, valores por extenso, datas em vários
 * formatos, "1,5k", quantidade × preço, cliente no meio da frase.
 */

export const SALE_SCHEMA = z.object({
  cliente: z.string().min(1).describe("Nome do cliente, como escrito (sem 'Sr.', 'Sra.', 'cliente')"),
  valor: z.number().positive().describe("Valor TOTAL da venda em reais, número com ponto decimal (ex.: 1497.5)"),
  produto: z.string().min(1).describe("Nome do produto ou curso vendido, sem a quantidade"),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("Data da venda no formato AAAA-MM-DD"),
});
export type Sale = z.infer<typeof SALE_SCHEMA>;

export const L2_SYSTEM =
  "Você extrai vendas de textos livres de uma escola online. Devolva só os campos pedidos. " +
  "O valor é o total da venda em reais (se houver quantidade × preço, multiplique). " +
  "Datas sem ano são de 2026. Hoje é 2026-12-02.";

export const l2Prompt = (line: string) => `Extraia a venda desta linha:\n${line}`;

type Ex = { id: string; line: string; expected: Sale };

const C = [
  "Ana Souza", "Bruno Lima", "Carla Mendes", "Diego Rocha", "Elisa Prado", "Fábio Nunes", "Gabriela Torres",
  "Hugo Martins", "Isabela Costa", "João Pedro Alves", "Karina Duarte", "Lucas Ferreira", "Mariana Ribeiro",
];
const P = [
  "Curso de Python", "Formação Data Science", "Curso de Excel Avançado", "Mentoria de Carreira",
  "Curso de SQL", "Bootcamp Front-end", "Curso de Power BI", "Assinatura Anual Premium",
];
const MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const brl = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pad = (n: number) => String(n).padStart(2, "0");

/* Cada formato recebe (cliente, produto, valor, dia, mês) e escreve a linha de um jeito. */
const FORMATS: ((c: string, p: string, v: number, d: number, m: number) => string)[] = [
  (c, p, v, d, m) => `Venda: ${p} para ${c}, R$ ${brl(v)}, ${pad(d)}/${pad(m)}/2026`,
  (c, p, v, d, m) => `${c} comprou o ${p} por ${brl(v)} reais no dia ${d} de ${MES[m - 1]}`,
  (c, p, v, d, m) => `${pad(d)}/${pad(m)} - ${p} - cliente ${c} - valor R$${v.toFixed(2)}`,
  (c, p, v, d, m) => `fechei ${p} c/ ${c} hj (${d}/${m}/26), ${brl(v)} no pix`,
  (c, p, v, d, m) => `2026-${pad(m)}-${pad(d)};${c};${p};${v.toFixed(2).replace(".", ",")}`,
  (c, p, v, d, m) => `Pedido aprovado em ${d} de ${MES[m - 1]} de 2026: ${c} levou ${p} (total ${brl(v)})`,
  (c, p, v, d, m) => `[${pad(d)}.${pad(m)}.2026] ${p.toUpperCase()} vendido para ${c.toUpperCase()} — R$ ${brl(v)}`,
];

function build(): Ex[] {
  const out: Ex[] = [];
  let i = 0;
  // 42 linhas "normais" girando clientes, produtos, formatos e datas.
  for (; i < 42; i++) {
    const c = C[i % C.length];
    const p = P[(i * 3) % P.length];
    const v = Math.round((97 + ((i * 7919) % 2900) + (i % 3) * 0.5) * 100) / 100;
    const d = 1 + ((i * 11) % 28);
    const m = 1 + ((i * 5) % 11);
    out.push({
      id: `v${String(i + 1).padStart(2, "0")}`,
      line: FORMATS[i % FORMATS.length](c, p, v, d, m),
      expected: { cliente: c, valor: v, produto: p, data: `2026-${pad(m)}-${pad(d)}` },
    });
  }
  // 8 casos difíceis, escritos à mão.
  const hard: [string, Sale][] = [
    ["3 licenças do Curso de SQL a R$ 297,00 cada para Bruno Lima em 12/11/2026", { cliente: "Bruno Lima", valor: 891, produto: "Curso de SQL", data: "2026-11-12" }],
    ["Carla Mendes - Bootcamp Front-end - 1,5k - 05/10/2026", { cliente: "Carla Mendes", valor: 1500, produto: "Bootcamp Front-end", data: "2026-10-05" }],
    ["Vendemos a Mentoria de Carreira para o Sr. Hugo Martins por mil e duzentos reais, dia 20 de agosto", { cliente: "Hugo Martins", valor: 1200, produto: "Mentoria de Carreira", data: "2026-08-20" }],
    ["Assinatura Anual Premium: 12x de R$ 49,90 — cliente Isabela Costa — 01/09/2026", { cliente: "Isabela Costa", valor: 598.8, produto: "Assinatura Anual Premium", data: "2026-09-01" }],
    ["Elisa Prado comprou Curso de Excel Avançado (R$ 397,00) com cupom de R$ 50,00 de desconto em 15/06/2026", { cliente: "Elisa Prado", valor: 347, produto: "Curso de Excel Avançado", data: "2026-06-15" }],
    ["ontem 01/12 o João Pedro Alves pagou 2 x Curso de Power BI de 199,90", { cliente: "João Pedro Alves", valor: 399.8, produto: "Curso de Power BI", data: "2026-12-01" }],
    ["Formação Data Science | Mariana Ribeiro | R$ 2.997 | 30/04/2026 | boleto", { cliente: "Mariana Ribeiro", valor: 2997, produto: "Formação Data Science", data: "2026-04-30" }],
    ["Karina Duarte fechou o Curso de Python no dia 7/3, valor cheio de quatrocentos e noventa e sete reais", { cliente: "Karina Duarte", valor: 497, produto: "Curso de Python", data: "2026-03-07" }],
  ];
  hard.forEach(([line, expected], k) => out.push({ id: `v${i + k + 1}`, line, expected }));
  return out;
}

export const SALES: Ex[] = build();

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\b(sr|sra|cliente)\.?\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Confere campo a campo. Acerto = os quatro certos. */
export function scoreSale(got: unknown, expected: Sale): { ok: boolean; why?: string } {
  const p = SALE_SCHEMA.safeParse(got);
  if (!p.success) return { ok: false, why: "não passou no schema" };
  const g = p.data;
  const wrong: string[] = [];
  if (norm(g.cliente) !== norm(expected.cliente)) wrong.push(`cliente "${g.cliente}"`);
  if (Math.abs(g.valor - expected.valor) > 0.011) wrong.push(`valor ${g.valor}`);
  if (!norm(g.produto).includes(norm(expected.produto)) && !norm(expected.produto).includes(norm(g.produto))) wrong.push(`produto "${g.produto}"`);
  if (g.data !== expected.data) wrong.push(`data ${g.data}`);
  return wrong.length ? { ok: false, why: wrong.join(", ") } : { ok: true };
}
