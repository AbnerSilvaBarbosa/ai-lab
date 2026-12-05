import { z } from "zod";
import type { NfRejected } from "./types";

/*
 * Níveis 6 e 7: pipeline de NF. Entrada = CSV de vendas; saída = CSV pronto para emitir as notas,
 * separado por gateway (Guru × Asaas). Tudo aqui é determinístico e neutro: os frameworks só
 * orquestram os passos. O LLM entra SÓ nas linhas sem origem (ambíguas), para decidir o gateway
 * pela descrição. No nível 7, o pipeline pausa antes de gerar o CSV para um humano aprovar.
 */

export const NF_INPUT_HEADER = "id;data;cliente;documento;valor;origem;descricao";
export const NF_OUTPUT_HEADER = "gateway;id;data;cliente;documento;valor;codigo_servico";

export type Gateway = "guru" | "asaas";
/** Linha crua do CSV (strings, como chegou). */
export type NfRow = { id: string; data: string; cliente: string; documento: string; valor: string; origem: string; descricao: string };
/** Linha validada. `origem` null = ambígua (vai ao LLM). */
export type NfLine = { id: string; data: string; cliente: string; documento: string; valor: number; origem: Gateway | null; descricao: string };
export type NfFinal = NfLine & { gateway: Gateway };

/* ------------------------------------------------------------------ passos determinísticos */

export function parseCsv(csv: string): NfRow[] {
  const [, ...lines] = csv.trim().split(/\r?\n/);
  return lines.filter((l) => l.trim()).map((l) => {
    const [id, data, cliente, documento, valor, origem, ...rest] = l.split(";");
    return { id: id.trim(), data: data.trim(), cliente: cliente.trim(), documento: documento.trim(), valor: valor.trim(), origem: origem ?? "", descricao: rest.join(";").trim() };
  });
}

/** "1.497,00", "R$ 397,00", "497" → número. */
function parseValor(v: string): number {
  const s = v.replace(/R\$\s*/i, "").replace(/\s/g, "");
  return Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s);
}

/** "05/11/2026" → "2026-11-05", ou null se a data não existe (31/11, 30/02...). */
function parseData(d: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d);
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const dt = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd)));
  return dt.getUTCDate() === Number(dd) && dt.getUTCMonth() === Number(mm) - 1 ? `${yyyy}-${mm}-${dd}` : null;
}

/** "GURU ", "Guru" → guru; "Asaas" → asaas; vazio, "-", "?" → null (ambígua). */
export function normalizeOrigem(o: string): Gateway | null {
  const s = o.trim().toLowerCase();
  return s === "guru" || s === "asaas" ? s : null;
}

/** Valida uma linha: CPF (11 dígitos) ou CNPJ (14), valor > 0 e data que existe. */
export function validateRow(r: NfRow): { ok: true; line: NfLine } | { ok: false; rejected: NfRejected } {
  const documento = r.documento.replace(/\D/g, "");
  if (documento.length !== 11 && documento.length !== 14) return { ok: false, rejected: { id: r.id, motivo: `documento inválido (${documento.length} dígitos)` } };
  const valor = parseValor(r.valor);
  if (!Number.isFinite(valor) || valor <= 0) return { ok: false, rejected: { id: r.id, motivo: `valor inválido (${r.valor})` } };
  const data = parseData(r.data);
  if (!data) return { ok: false, rejected: { id: r.id, motivo: `data inválida (${r.data})` } };
  return { ok: true, line: { id: r.id, data, cliente: r.cliente, documento, valor, origem: normalizeOrigem(r.origem), descricao: r.descricao } };
}

export function validateRows(rows: NfRow[]): { valid: NfLine[]; rejected: NfRejected[] } {
  const valid: NfLine[] = [];
  const rejected: NfRejected[] = [];
  for (const r of rows) {
    const v = validateRow(r);
    if (v.ok) valid.push(v.line);
    else rejected.push(v.rejected);
  }
  return { valid, rejected };
}

export const isAmbiguous = (l: NfLine) => l.origem === null;

/** Junta o gateway: o da origem, ou o decidido (LLM no nível 6, humano no nível 7) para as ambíguas. */
export function assignGateways(valid: NfLine[], decided: Record<string, Gateway>): NfFinal[] {
  return valid.map((l) => {
    const gateway = l.origem ?? decided[l.id];
    if (!gateway) throw new Error(`linha ${l.id} ficou sem gateway`);
    return { ...l, gateway };
  });
}

/** Código de serviço da NF pela descrição: licença de software, mentoria/consultoria ou curso. */
export function codigoServico(descricao: string): string {
  const d = descricao.toLowerCase();
  if (d.includes("licença")) return "1.05";
  if (d.includes("mentoria")) return "17.01";
  return "8.02";
}

/** CSV final: cabeçalho fixo, ordenado por gateway e id. */
export function toFinalCsv(lines: NfFinal[]): string {
  const rows = [...lines]
    .sort((a, b) => a.gateway.localeCompare(b.gateway) || a.id.localeCompare(b.id))
    .map((l) => [l.gateway, l.id, l.data, l.cliente, l.documento, l.valor.toFixed(2), codigoServico(l.descricao)].join(";"));
  return [NF_OUTPUT_HEADER, ...rows].join("\n");
}

/* ------------------------------------------------------------------ o único passo com LLM */

export const NF_CLASSIFY_SYSTEM =
  "Você classifica vendas de uma escola online pelo gateway que recebeu o pagamento. Responda só com o gateway e um motivo curto.\n" +
  "- guru: vendas feitas na página de vendas e no checkout da Guru (cartão, Pix ou boleto no checkout), inclusive afiliados, order bump e upsell.\n" +
  "- asaas: cobranças emitidas pelo financeiro no Asaas: boleto ou Pix de cobrança, link de pagamento, fatura, nota de cobrança e assinaturas B2B cobradas pelo financeiro.";

export const NF_CLASSIFY_SCHEMA = z.object({
  gateway: z.enum(["guru", "asaas"]).describe("Gateway que recebeu o pagamento"),
  motivo: z.string().describe("Motivo curto, em uma frase"),
});
export type NfClassification = z.infer<typeof NF_CLASSIFY_SCHEMA>;

export const nfClassifyPrompt = (l: NfLine) =>
  `Venda ${l.id}: cliente "${l.cliente}", valor R$ ${l.valor.toFixed(2)}. Descrição: "${l.descricao}". Qual gateway recebeu?`;

/* ------------------------------------------------------------------ lotes com gabarito */

export type NfCase = {
  id: string;
  label: string;
  csv: string;
  /** Gateway verdadeiro de cada linha ambígua (o "humano" do nível 7 aprova com estes). */
  truth: Record<string, Gateway>;
  expected: { csv: string; rejectedIds: string[] };
};

const LOTE_A = `${NF_INPUT_HEADER}
A01;03/11/2026;Ana Souza;123.456.789-09;497,00;guru;Curso de Python - checkout
A02;03/11/2026;Escola Pirilampo Ltda;12.345.678/0001-90;4.890,00;asaas;Licença Empresa anual - boleto
A03;04/11/2026;Bruno Lima;98765432100;297,90;GURU ;Curso de SQL
A04;05/11/2026;Carla Mendes;111.222.333-44;1.497,00;;Formação Data Science - pagamento no checkout da Guru, cartão em 3x
A05;05/11/2026;Diego Rocha;222.333.444-5;397,00;guru;Curso de Excel Avançado
A06;06/11/2026;Clínica Sol ME;23.456.789/0001-01;1.200,00;Asaas;Mentoria de Carreira para a equipe - Pix de cobrança
A07;07/11/2026;Elisa Prado;333.444.555-66;0,00;guru;Curso de Power BI - cupom de 100%
A08;08/11/2026;Fábio Nunes;444.555.666-77;2.997,00;;Formação Data Science - boleto gerado pelo Asaas
A09;09/11/2026;Gabriela Torres;555.666.777-88;199,90;guru;Curso de Power BI
A10;31/11/2026;Hugo Martins;666.777.888-99;497,00;guru;Curso de Python
A11;10/11/2026;Grupo Norte SA;34.567.890/0001-12;9.780,00;;Renovação anual da licença corporativa, cobrada por fatura
A12;11/11/2026;Isabela Costa;777.888.999-00;129,90;guru;Assinatura Mensal Premium
A13;12/11/2026;João Pedro Alves;888.999.000-11;97,00;;Order bump no checkout: Curso de Excel Avançado
A14;12/11/2026;Karina Duarte;999.000.111-22;1.497,00;asaas;Formação Data Science - link de pagamento
A15;13/11/2026;Lucas Ferreira;000.111.222-33;297,90;guru;Curso de SQL
A16;14/11/2026;Mariana Ribeiro;121.212.121-21;1.200,00;-;Mentoria de Carreira - venda de afiliado pela página de vendas`;

const LOTE_B = `${NF_INPUT_HEADER}
B01;01/12/2026;Nexo Dados Ltda;45.678.901/0001-23;14.670,00;asaas;Licença Empresa anual (3 unidades) - boleto
B02;01/12/2026;Ana Souza;123.456.789-09;R$ 397,00;guru;Curso de Excel Avançado
B03;02/12/2026;Oficina 42 ME;56.789.012/0001-34;2.400,00;;Mentoria de Carreira in company - nota de cobrança enviada pelo financeiro
B04;02/12/2026;Bruno Lima;987.654.321-00;497;guru;Curso de Python
B05;03/12/2026;Padaria Mimo;67.890.123/0001-4;1.200,00;asaas;Mentoria de Carreira
B06;03/12/2026;Carla Mendes;111.222.333-44;99,90;;Upsell do Curso de SQL logo após a compra, cartão de crédito
B07;04/12/2026;Diego Rocha;222.333.444-55;2.997,00;GURU;Formação Data Science
B08;04/12/2026;Elisa Prado;333.444.555-66;-150,00;asaas;Estorno parcial do Curso de Python
B09;05/12/2026;Rede Alfa SA;78.901.234/0001-56;19.560,00;;Assinatura recorrente B2B no cartão, cobrança mensal automática feita pelo financeiro
B10;05/12/2026;Fábio Nunes;444.555.666-77;129,90;guru;Assinatura Mensal Premium
B11;06/12/2026;Gabriela Torres;555.666.777-88;497,00;;Curso de Python comprado pela página de vendas (Pix no checkout)
B12;07/12/2026;Hugo Martins;666.777.888-99;1.497,00;asaas;Formação Data Science - Pix de cobrança
B13;08/12/2026;Isabela Costa;777.888.999-00;297,90;guru;Curso de SQL
B14;09/12/2026;Vértice Consultoria;89.012.345/0001-67;3.600,00;?;Mentoria de Carreira para 3 gestores - boleto emitido no Asaas
B15;10/12/2026;João Pedro Alves;888.999.000-11;199,90;Guru;Curso de Power BI`;

/** Lote sem nenhuma linha ambígua: o ramo do LLM não pode rodar (0 chamadas). */
const LOTE_C = `${NF_INPUT_HEADER}
C01;15/12/2026;Karina Duarte;999.000.111-22;497,00;guru;Curso de Python
C02;15/12/2026;Web Prisma Ltda;90.123.456/0001-78;4.890,00;asaas;Licença Empresa anual - boleto
C03;16/12/2026;Lucas Ferreira;000.111.222-33;1.497,00;Guru;Formação Data Science
C04;16/12/2026;Mariana Ribeiro;121.212.121-21;129,90;guru;Assinatura Mensal Premium
C05;17/12/2026;Toca Pet ME;01.234.567/0001-89;1.200,00;ASAAS;Mentoria de Carreira - link de pagamento
C06;17/12/2026;Ana Souza;123.456.789;297,90;guru;Curso de SQL
C07;18/12/2026;Bruno Lima;987.654.321-00;199,90;guru;Curso de Power BI
C08;18/12/2026;Uni Saber SA;12.121.212/0001-21;9.780,00;asaas;Licença Empresa anual (2 unidades) - Pix de cobrança
C09;19/12/2026;Carla Mendes;111.222.333-44;397,00;guru;Curso de Excel Avançado
C10;19/12/2026;Diego Rocha;222.333.444-55;2.997,00;guru;Formação Data Science`;

function makeCase(id: string, label: string, csv: string, truth: Record<string, Gateway>): NfCase {
  const { valid, rejected } = validateRows(parseCsv(csv));
  return { id, label, csv, truth, expected: { csv: toFinalCsv(assignGateways(valid, truth)), rejectedIds: rejected.map((r) => r.id) } };
}

export const NF_CASES: NfCase[] = [
  makeCase("lote-a", "Lote A: 16 vendas, 5 sem origem, 3 inválidas", LOTE_A, { A04: "guru", A08: "asaas", A11: "asaas", A13: "guru", A16: "guru" }),
  makeCase("lote-b", "Lote B: 15 vendas, 5 sem origem, 2 inválidas", LOTE_B, { B03: "asaas", B06: "guru", B09: "asaas", B11: "guru", B14: "asaas" }),
  makeCase("lote-c", "Lote C: 10 vendas, todas com origem (o LLM não deve rodar)", LOTE_C, {}),
];

/* ------------------------------------------------------------------ pontuação */

/** Acerto = CSV final idêntico ao gabarito (linha a linha) e as mesmas linhas recusadas. */
export function scoreNf(got: { csv: string; rejected: NfRejected[] }, c: NfCase): { ok: boolean; why?: string } {
  const norm = (s: string) => s.trim().split(/\r?\n/).map((l) => l.trim());
  const gotLines = norm(got.csv);
  const expLines = norm(c.expected.csv);
  const wrong: string[] = [];
  const missing = expLines.filter((l) => !gotLines.includes(l));
  const extra = gotLines.filter((l) => !expLines.includes(l));
  if (missing.length || extra.length) wrong.push(`CSV difere: faltam ${missing.length}, sobram ${extra.length}${missing[0] ? ` (ex.: ${missing[0]})` : ""}`);
  else if (gotLines.join("\n") !== expLines.join("\n")) wrong.push("CSV fora de ordem");
  const gotRej = got.rejected.map((r) => r.id).sort().join(",");
  if (gotRej !== [...c.expected.rejectedIds].sort().join(",")) wrong.push(`recusadas ${gotRej || "nenhuma"} (esperado ${c.expected.rejectedIds.join(",")})`);
  return wrong.length ? { ok: false, why: wrong.join("; ") } : { ok: true };
}

/* ------------------------------------------------------------------ para a demonstração da tela */

/** Um CSV "a;b;c" com cabeçalho → linhas como objetos (cabeçalho = chaves). */
export function csvTable(csv: string): Record<string, string>[] {
  const [head, ...lines] = csv.trim().split(/\r?\n/);
  if (!head) return [];
  const keys = head.split(";");
  return lines.filter((l) => l.trim()).map((l) => {
    const cells = l.split(";");
    return Object.fromEntries(keys.map((k, i) => [k, i === keys.length - 1 ? cells.slice(i).join(";") : (cells[i] ?? "")]));
  });
}

/** Ids das linhas válidas sem origem: as únicas que vão ao LLM. */
export const ambiguousIds = (csv: string) => validateRows(parseCsv(csv)).valid.filter(isAmbiguous).map((l) => l.id);
