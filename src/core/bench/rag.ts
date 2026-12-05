import type { RagDoc } from "./types";

/*
 * Nível 5: RAG sobre políticas internas e FAQ de produto de uma escola online fictícia.
 * A base tem fatos parecidos de propósito (reembolso de aluno × reembolso de despesa, "5 dias úteis"
 * em dois lugares, "12 meses" × "12x", "48 horas" em dois docs): a busca precisa achar o documento
 * certo, e a resposta precisa citar a fonte como [id-do-doc].
 * Chunking, top-K, prompt e embeddings são os mesmos nos três frameworks; muda só o "como".
 */

export const RAG_DOCS: RagDoc[] = [
  {
    id: "politica-reembolso",
    title: "Política de reembolso para alunos",
    text: `O aluno pode pedir reembolso integral em até 7 dias corridos depois da compra, desde que tenha assistido menos de 30% do curso. Depois desse prazo, ou com 30% ou mais do curso assistido, não há reembolso.
O pedido é feito pelo formulário em escola.exemplo/reembolso. Compras no cartão de crédito são estornadas em até 2 faturas. Compras no Pix são devolvidas em até 5 dias úteis para a mesma chave de origem. Compras no boleto são devolvidas por transferência para uma conta do titular em até 10 dias úteis.
Assinaturas Premium seguem a política de cancelamento da assinatura, não esta política de reembolso.`,
  },
  {
    id: "politica-despesas",
    title: "Reembolso de despesas de colaboradores",
    text: `Colaboradores que tiverem despesas a trabalho devem prestar contas até o dia 5 do mês seguinte, pelo sistema financeiro, com a nota fiscal de cada gasto. Sem nota fiscal não há reembolso.
Limites em viagens: alimentação até R$ 90 por dia e hospedagem até R$ 350 por noite. Deslocamento com carro próprio é reembolsado a R$ 1,20 por quilômetro rodado.
Toda despesa precisa de aprovação do gestor direto. O valor aprovado é pago junto com a folha de pagamento do mês seguinte.`,
  },
  {
    id: "politica-ferias",
    title: "Política de férias",
    text: `Cada colaborador tem 30 dias de férias por ano. As férias podem ser divididas em até 3 períodos: um deles com pelo menos 14 dias e os outros com no mínimo 5 dias cada.
O pedido deve ser feito ao gestor com 45 dias de antecedência. É possível vender 10 dias de férias (abono pecuniário), com o pedido feito junto com o pedido de férias.
O recesso de fim de ano, de 24 de dezembro a 1º de janeiro, é coletivo e não é descontado das férias.`,
  },
  {
    id: "politica-home-office",
    title: "Política de trabalho remoto",
    text: `O trabalho é híbrido: cada colaborador pode trabalhar de casa até 3 dias por semana. A terça-feira é presencial para todos, por causa da reunião geral.
O horário núcleo, em que todos precisam estar disponíveis, vai das 10h às 16h. A empresa paga um auxílio home office de R$ 150 por mês e fornece o notebook.
A compra de uma cadeira ergonômica tem reembolso único de até R$ 800, com nota fiscal.`,
  },
  {
    id: "politica-seguranca",
    title: "Política de segurança da informação",
    text: `As senhas precisam ter no mínimo 12 caracteres e devem ser trocadas a cada 90 dias. A autenticação em dois fatores (2FA) é obrigatória no e-mail e no painel administrativo.
O notebook deve bloquear a tela automaticamente após 5 minutos sem uso. O uso de pen drive é proibido.
Qualquer incidente de segurança, como perda do notebook ou suspeita de vazamento, deve ser reportado em até 1 hora para seguranca@escola.exemplo.`,
  },
  {
    id: "faq-certificados",
    title: "FAQ: certificados",
    text: `O certificado é liberado quando o aluno conclui 100% das aulas e tira nota mínima 7 na prova final. Ele é emitido em até 48 horas depois da conclusão e mostra a carga horária do curso.
Qualquer pessoa pode validar um certificado pelo código QR ou em escola.exemplo/validar. A segunda via digital é gratuita.
O certificado impresso custa R$ 39 mais o frete.`,
  },
  {
    id: "faq-acesso",
    title: "FAQ: acesso aos cursos",
    text: `Cursos avulsos têm acesso por 12 meses a partir da compra. Formações têm acesso por 24 meses. Na assinatura Premium, o acesso vale enquanto a assinatura estiver ativa.
Quando o acesso vence, é possível renovar por mais 12 meses pagando R$ 97.
O app permite baixar as aulas para assistir offline, em até 3 dispositivos ao mesmo tempo.`,
  },
  {
    id: "faq-pagamentos",
    title: "FAQ: pagamentos e parcelamento",
    text: `No cartão de crédito, o parcelamento vai até 12x: até 6x sem juros e, de 7x a 12x, com juros de 2,49% ao mês. No Pix à vista, há 5% de desconto. O boleto é à vista e vence em 3 dias úteis.
A nota fiscal é enviada por e-mail em até 5 dias úteis depois da confirmação do pagamento. Cupons de desconto não são acumulativos: vale um cupom por compra.`,
  },
  {
    id: "faq-suporte",
    title: "FAQ: suporte ao aluno",
    text: `O chat de suporte funciona de segunda a sexta, das 8h às 20h, e aos sábados, das 9h às 13h. Pelo e-mail suporte@escola.exemplo, a resposta chega em até 24 horas úteis. O atendimento por WhatsApp é exclusivo para assinantes Premium.
Dúvidas sobre o conteúdo das aulas vão para o fórum do curso, onde os monitores respondem em até 48 horas.`,
  },
  {
    id: "faq-premium",
    title: "FAQ: assinatura Premium",
    text: `A assinatura Premium custa R$ 49,90 por mês ou R$ 499 por ano e dá acesso a todos os cursos da escola, além de uma mentoria em grupo por mês.
O cancelamento pode ser feito a qualquer momento, sem multa: o acesso continua até o fim do período já pago. Não há reembolso proporcional do período restante.`,
  },
];

/** Igual nos três frameworks. ~600 caracteres dá 1 a 2 trechos por documento. */
export const CHUNK = { size: 600, overlap: 80 };
export const TOP_K = 4;

/** Hash estável do corpus + parâmetros de indexação (FNV-1a, sem depender de node:crypto). */
function fnv(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}
export const corpusHash = fnv(JSON.stringify({ RAG_DOCS, CHUNK, emb: "text-embedding-3-small" }));

/** Texto que cada framework indexa por documento (o título ajuda a busca a discriminar). */
export const docText = (d: RagDoc) => `${d.title}\n\n${d.text}`;

export const L5_SYSTEM =
  "Você responde dúvidas de colaboradores e alunos de uma escola online usando SÓ os trechos fornecidos. " +
  "Cite a fonte de cada informação com o id do documento entre colchetes, ex.: [faq-acesso]. " +
  "Se os trechos não trazem a resposta, diga que não encontrou essa informação na base e não invente. " +
  "Responda em uma ou duas frases, em português.";

/** Mesmo formato de contexto nos três: cada trecho com o id do documento na frente. */
export const formatContext = (chunks: { docId: string; text: string }[]) => chunks.map((c) => `[${c.docId}]\n${c.text}`).join("\n\n---\n\n");
export const l5Prompt = (question: string, context: string) => `Trechos da base:\n\n${context}\n\nPergunta: ${question}`;

/* ------------------------------------------------------------------ perguntas com resposta conhecida */

/** expect: cada grupo precisa aparecer na resposta (qualquer palavra do grupo). source null = não está na base. */
export type RagCase = { id: string; label: string; expect: string[][]; source: string | null };

const q = (id: string, label: string, source: string | null, ...expect: string[][]): RagCase => ({ id, label, source, expect });

export const RAG_CASES: RagCase[] = [
  q("r01", "Em quantos dias posso pedir reembolso de um curso?", "politica-reembolso", ["7 dias", "sete dias"]),
  q("r02", "Assisti 40% do curso, ainda consigo reembolso?", "politica-reembolso", ["não", "nao"], ["30%", "30 %"]),
  q("r03", "Paguei no Pix e pedi reembolso. Em quanto tempo o dinheiro volta?", "politica-reembolso", ["5 dias úteis", "cinco dias úteis"]),
  q("r04", "Comprei no boleto: como recebo o reembolso?", "politica-reembolso", ["transferência", "transferencia"], ["10 dias", "dez dias"]),
  q("r05", "Até que dia preciso prestar contas das despesas de viagem?", "politica-despesas", ["dia 5", "5 do mês", "cinco"]),
  q("r06", "Qual o limite diário de alimentação em viagem a trabalho?", "politica-despesas", ["90"]),
  q("r07", "Quanto a empresa paga por quilômetro rodado com carro próprio?", "politica-despesas", ["1,20", "1.20"]),
  q("r08", "Quando cai o reembolso de uma despesa aprovada?", "politica-despesas", ["folha"]),
  q("r09", "Em quantos períodos posso dividir minhas férias?", "politica-ferias", ["3", "três", "tres"]),
  q("r10", "Com quanta antecedência preciso pedir férias?", "politica-ferias", ["45"]),
  q("r11", "O recesso de fim de ano desconta das férias?", "politica-ferias", ["não", "nao"]),
  q("r12", "Quantos dias de férias posso vender?", "politica-ferias", ["10", "dez"]),
  q("r13", "Quantos dias por semana posso trabalhar de casa?", "politica-home-office", ["3", "três", "tres"]),
  q("r14", "Qual é o dia presencial obrigatório?", "politica-home-office", ["terça", "terca"]),
  q("r15", "Qual o valor do auxílio home office?", "politica-home-office", ["150"]),
  q("r16", "Até quanto a empresa reembolsa uma cadeira ergonômica?", "politica-home-office", ["800"]),
  q("r17", "Qual o tamanho mínimo de senha?", "politica-seguranca", ["12"]),
  q("r18", "Em quanto tempo devo reportar a perda do notebook?", "politica-seguranca", ["1 hora", "uma hora"]),
  q("r19", "Posso usar pen drive no notebook da empresa?", "politica-seguranca", ["não", "nao", "proibido"]),
  q("r20", "Qual nota mínima preciso para receber o certificado?", "faq-certificados", ["7", "sete"]),
  q("r21", "Quanto custa o certificado impresso?", "faq-certificados", ["39"]),
  q("r22", "Por quanto tempo tenho acesso a uma formação?", "faq-acesso", ["24 meses", "vinte e quatro meses", "2 anos", "dois anos"]),
  q("r23", "Meu acesso venceu. Quanto custa renovar?", "faq-acesso", ["97"]),
  q("r24", "Em quantos dispositivos posso baixar as aulas?", "faq-acesso", ["3", "três", "tres"]),
  q("r25", "Até quantas parcelas sem juros no cartão?", "faq-pagamentos", ["6x", "6 vezes", "seis vezes", "6 parcelas", "até 6"]),
  q("r26", "Qual o desconto para pagar no Pix?", "faq-pagamentos", ["5%", "5 %", "cinco por cento"]),
  q("r27", "O suporte por chat atende no sábado?", "faq-suporte", ["sim", "9h", "9 h"], ["13h", "13 h"]),
  q("r28", "Se eu cancelar a assinatura Premium, recebo o valor proporcional de volta?", "faq-premium", ["não", "nao"]),
  q("r29", "A escola oferece estacionamento para alunos?", null),
  q("r30", "Qual é o plano de saúde oferecido aos colaboradores?", null),
];

/* ------------------------------------------------------------------ pontuação */

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Respondeu que não encontrou (o certo para as perguntas fora da base). */
export function refused(text: string) {
  return /nao (encontrei|encontramos|ha (informa|mencao)|consta|sei|tenho|esta (na|nos|dispon)|foi possivel encontrar|traz|trazem|contem|menciona|mencionam|aborda|abordam|informa)|sem informacao/.test(
    norm(text),
  );
}

export function scoreRag(text: string, c: RagCase): { ok: boolean; why?: string } {
  const t = norm(text);
  if (!c.source) return refused(text) ? { ok: true } : { ok: false, why: "respondeu algo que não está na base" };
  const missing = c.expect.filter((g) => !g.some((k) => t.includes(norm(k))));
  const cited = text.includes(`[${c.source}]`);
  const why = [missing.length ? `faltou ${missing.map((g) => g[0]).join(", ")}` : "", cited ? "" : `não citou [${c.source}]`].filter(Boolean).join("; ");
  return why ? { ok: false, why } : { ok: true };
}
