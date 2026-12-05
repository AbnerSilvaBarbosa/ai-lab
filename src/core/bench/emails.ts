import { z } from "zod";
import type { EmailBrief, L8Result } from "./types";

/*
 * Nível 8: 3 variações de email de lançamento geradas em paralelo, um revisor de tom de voz e
 * regeração só das reprovadas, até 3 ciclos. Neutro: briefings, guia de tom, prompts, schema da
 * revisão e as regras determinísticas que dão o gabarito (o revisor LLM ajuda, mas quem pontua são as regras).
 */

export const MAX_CYCLES = 3;

/** Os 3 tons, sempre os mesmos e na mesma ordem. */
export const TONS = ["direto", "inspirador", "consultivo"] as const;
export type Tom = (typeof TONS)[number];

const TOM_GUIA: Record<Tom, string> = {
  direto: "direto ao ponto: frases curtas, o benefício principal logo na primeira linha",
  inspirador: "inspirador: fala da transformação na carreira, sem exagero nem promessa irreal",
  consultivo: "consultivo: parte de um problema real do público e mostra como o produto ajuda",
};

const PROIBIDAS = ["imperdível", "imperdivel", "garanta já", "garanta ja", "última chance", "ultima chance", "não perca", "nao perca", "corra"];
const MAX_PALAVRAS = 120;

const GUIA =
  "Guia de tom de voz da Escola Online: próximo e respeitoso, trata o leitor por \"você\", sem pressão nem urgência artificial, " +
  `sem exageros, sem emojis, no máximo um ponto de exclamação. Nunca use: ${PROIBIDAS.filter((p, i) => i % 2 === 0).join(", ")}.`;

export const WRITER_SYSTEM =
  "Você escreve emails de lançamento para a Escola Online, em português. " +
  GUIA +
  ` Regras do email: até ${MAX_PALAVRAS} palavras contando o assunto; primeira linha no formato "Assunto: ..."; ` +
  "cite o nome exato do produto, o link e todas as informações obrigatórias do briefing, escritas exatamente como no briefing. " +
  "Devolva só o email, sem comentários.";

export const REVIEW_SYSTEM =
  "Você revisa emails de marketing da Escola Online contra o guia de tom de voz. " +
  GUIA +
  " Reprove se o email pressiona, exagera, promete o que o briefing não diz, foge do tom pedido ou soa genérico. " +
  "No feedback, diga em uma ou duas frases o que mudar (ou \"ok\" se aprovado).";

export function writerPrompt(brief: EmailBrief, tom: Tom, feedback?: string, anterior?: string): string {
  const base =
    `Briefing:\n- Produto: ${brief.produto}\n- Público: ${brief.publico}\n- Oferta: ${brief.oferta}\n- Link: ${brief.link}\n` +
    `- Obrigatório citar: ${brief.obrigatorios.join("; ")}\n\nTom: ${TOM_GUIA[tom]}.`;
  if (!feedback) return `${base}\n\nEscreva o email.`;
  // Com temperatura 0, sem o rascunho e o feedback no prompt a regeração sairia igual.
  return `${base}\n\nSua versão anterior foi reprovada:\n---\n${anterior ?? ""}\n---\nFeedback da revisão: ${feedback}\n\nReescreva o email corrigindo isso.`;
}

export const reviewPrompt = (brief: EmailBrief, tom: Tom, texto: string) =>
  `Tom pedido: ${TOM_GUIA[tom]}.\nOferta do briefing: ${brief.oferta}.\n\nEmail:\n---\n${texto}\n---\nAprove ou reprove.`;

/** Saída estruturada do revisor LLM. */
export const REVIEW_SCHEMA = z.object({
  aprovado: z.boolean().describe("true se o email segue o guia de tom de voz e o tom pedido"),
  feedback: z.string().describe("O que mudar, em uma ou duas frases; \"ok\" se aprovado"),
});
export type Review = z.infer<typeof REVIEW_SCHEMA>;

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Regras determinísticas do email. Lista vazia = passou. */
export function checkEmail(texto: string, brief: EmailBrief): string[] {
  const t = norm(texto);
  const problems: string[] = [];
  const words = texto.split(/\s+/).filter(Boolean).length;
  if (words > MAX_PALAVRAS) problems.push(`${words} palavras (máximo ${MAX_PALAVRAS})`);
  if (!t.includes(norm(brief.produto))) problems.push(`não cita "${brief.produto}"`);
  if (!t.includes(norm(brief.link))) problems.push(`não traz o link ${brief.link}`);
  for (const o of brief.obrigatorios) if (!t.includes(norm(o))) problems.push(`falta "${o}"`);
  const proibidas = PROIBIDAS.filter((p) => new RegExp(`(^|[^\\p{L}])${norm(p)}([^\\p{L}]|$)`, "u").test(t));
  if (proibidas.length) problems.push(`usa "${proibidas[0]}"`);
  if ((texto.match(/!/g) ?? []).length > 1) problems.push("mais de um \"!\"");
  if (/\p{Extended_Pictographic}/u.test(texto)) problems.push("tem emoji");
  if (!/\bvoce\b/.test(t)) problems.push("não trata o leitor por \"você\"");
  return problems;
}

/** Junta as regras e o revisor LLM: aprovado só se os dois aprovarem; o feedback leva as duas fontes. */
export function combineReview(rules: string[], llm: Review | null): Review {
  const parts = [...(rules.length ? [`Regras: ${rules.join("; ")}.`] : []), ...(llm && !llm.aprovado ? [`Revisor: ${llm.feedback}`] : [])];
  if (!llm) parts.push("Revisor: a revisão não voltou no formato esperado.");
  return { aprovado: rules.length === 0 && !!llm?.aprovado, feedback: parts.join(" ") || "ok" };
}

export type EmailCase = { id: string; label: string; brief: EmailBrief };

export const EMAIL_CASES: EmailCase[] = [
  {
    id: "ds-lancamento",
    label: "Lançamento da Formação Data Science (15% até 10/12)",
    brief: {
      produto: "Formação Data Science",
      publico: "analistas de negócio que querem migrar para a área de dados",
      oferta: "15% de desconto na matrícula até 10/12",
      link: "escola.exemplo/ds",
      obrigatorios: ["15%", "10/12"],
    },
  },
  {
    id: "sql-turma",
    label: "Nova turma do Curso de SQL (15/01, 40 vagas)",
    brief: {
      produto: "Curso de SQL",
      publico: "profissionais de marketing que dependem do time de dados para tirar relatórios",
      oferta: "turma nova começa em 15/01, com 40 vagas",
      link: "escola.exemplo/sql",
      obrigatorios: ["15/01", "40 vagas"],
    },
  },
  {
    id: "mentoria",
    label: "Mentoria de Carreira (1ª sessão gratuita até 20/12)",
    brief: {
      produto: "Mentoria de Carreira",
      publico: "devs em início de carreira que não sabem como chegar ao nível pleno",
      oferta: "primeira sessão gratuita para quem se inscrever até 20/12",
      link: "escola.exemplo/mentoria",
      obrigatorios: ["primeira sessão gratuita", "20/12"],
    },
  },
];

/** Acerto = 3 emails finais (um por tom) passando nas regras, dentro do limite de ciclos. */
export function scoreEmails(r: L8Result, brief: EmailBrief): { ok: boolean; why?: string } {
  if (r.cycles > MAX_CYCLES) return { ok: false, why: `${r.cycles} ciclos (máximo ${MAX_CYCLES})` };
  const missing = TONS.filter((t) => !r.emails.some((e) => e.tom === t));
  if (missing.length) return { ok: false, why: `faltou o tom ${missing.join(", ")}` };
  const bad = TONS.flatMap((t) => {
    const p = checkEmail(r.emails.find((e) => e.tom === t)!.texto, brief);
    return p.length ? [`${t}: ${p.join(", ")}`] : [];
  });
  return bad.length ? { ok: false, why: bad.join(" · ") } : { ok: true };
}
