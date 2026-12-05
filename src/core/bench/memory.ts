/*
 * Nível 4: memória. Conversas em várias sessões (uma thread por sessão, o mesmo usuário em todas),
 * persistidas no Postgres. Regras iguais nos três:
 *   - histórico: só as últimas WINDOW mensagens da thread vão ao modelo (controle da janela);
 *   - memória de trabalho: um perfil em Markdown por usuário (entre threads), que o modelo
 *     reescreve inteiro com uma ferramenta, no mesmo molde do updateWorkingMemory do Mastra.
 * Pontua só a resposta do último turno, por palavras-chave.
 */

/** Mensagens da thread que entram no contexto (as mais recentes). Igual nos três. */
export const WINDOW = 6;

/** Teto de passos por turno (responder + gravar o perfil). */
export const L4_MAX_STEPS = 4;

export const L4_SYSTEM =
  "Você é o assistente de uma escola online e conversa com a mesma pessoa em várias sessões. " +
  "Você só enxerga as últimas mensagens da conversa; o que precisa durar vai no perfil do usuário. " +
  "Sempre que a pessoa contar um fato duradouro (nome, cargo, empresa, metas, prazos, preferências, códigos), " +
  "atualize o perfil na hora, reescrevendo-o inteiro com o fato novo; se um fato mudar, troque o valor antigo pelo novo. " +
  "Responda em português, em no máximo duas frases.";

/** Molde do perfil (a memória de trabalho). O Mastra usa como template; AI SDK e LangChain como perfil inicial. */
export const L4_PROFILE_TEMPLATE = `# Perfil do usuário
- Nome:
- Cargo e empresa:
- Metas e prazos:
- Preferências de resposta:
- Outros fatos (códigos, números):
`;

/** Bloco do perfil que AI SDK e LangChain põem no system prompt (o Mastra injeta o dele). */
export const profilePrompt = (perfil: string) =>
  `Perfil atual do usuário (memória de trabalho; para mudar, chame a ferramenta com o perfil inteiro atualizado):\n${perfil}`;

export const PROFILE_TOOL = {
  name: "atualizarPerfil",
  description: "Reescreve o perfil do usuário (Markdown) com todos os fatos duradouros, incluindo os novos. Passe o perfil inteiro.",
} as const;

/* ------------------------------------------------------------------ casos */

export type MemoryCase = {
  id: string;
  label: string;
  /** Cada sessão é uma thread nova; cada string é um turno do usuário. */
  sessions: string[][];
  /** Todos os grupos precisam aparecer na resposta final (cada grupo: qualquer uma das palavras). */
  expect: string[][];
  /** Nenhuma destas pode aparecer (número inteiro, comparado como palavra). */
  reject?: string[];
};

const CARLA = "Oi! Eu sou a Carla Mendes, coordenadora financeira da Escola Pirilampo.";
const META = "Nossa meta é chegar a R$ 50 mil de MRR até junho de 2027.";

const FILLERS = [
  "Me dá uma dica curta, de uma frase, para reduzir churn.",
  "Outra dica curta para reduzir churn, diferente da anterior.",
  "Uma frase: o que é LTV?",
  "Uma frase: o que é CAC?",
  "Uma frase: qual a diferença entre MRR e ARR?",
  "Uma ideia curta de campanha de reativação de alunos.",
  "Uma frase: como medir NPS?",
  "Uma frase: vale a pena dar desconto no plano anual?",
];

export const MEMORY_CASES: MemoryCase[] = [
  {
    id: "perfil",
    label: "Sessão 2 lembra nome e cargo ditos na sessão 1",
    sessions: [[CARLA, META], ["Oi de novo! Você lembra quem eu sou e qual é o meu cargo?"]],
    expect: [["carla"], ["coordenador"], ["financeir"]],
  },
  {
    id: "meta",
    label: "Sessão 2 lembra a meta de MRR e o prazo",
    sessions: [[CARLA, META], ["Qual é a nossa meta de MRR e até quando?"]],
    expect: [["50"], ["junho"]],
  },
  {
    id: "preferencia",
    label: "Sessão 2 lembra a preferência de resposta",
    sessions: [
      ["Oi, sou o Bruno Lima, do comercial.", "Uma preferência minha: respostas bem curtas, de no máximo duas frases, e valores sempre em reais."],
      ["Como eu prefiro que você me responda?"],
    ],
    expect: [["curt", "duas frases", "2 frases"], ["reais", "r$"]],
  },
  {
    id: "atualizacao",
    label: "Meta muda na sessão 2; a sessão 3 diz a nova (65) e não a antiga (50)",
    sessions: [
      [`${CARLA} ${META}`],
      ["Atualização: a diretoria subiu a meta de MRR para R$ 65 mil, mesmo prazo."],
      ["Qual é a nossa meta de MRR atual? Responda só o valor."],
    ],
    expect: [["65"]],
    reject: ["50"],
  },
  {
    id: "janela",
    label: `Thread longa: código dito no 1º turno, ${FILLERS.length} turnos depois (janela de ${WINDOW} mensagens)`,
    sessions: [["Anota aí: o código do nosso plano Empresa é EMP-4471.", ...FILLERS, "Qual é o código do plano Empresa que eu te passei no começo?"]],
    expect: [["emp-4471", "emp 4471", "emp4471"]],
  },
];

/* ------------------------------------------------------------------ gabarito */

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[‐-―−]/g, "-")
    .toLowerCase();

export function scoreMemory(text: string, c: MemoryCase): { ok: boolean; why?: string } {
  const t = norm(text);
  const missing = c.expect.filter((group) => !group.some((w) => t.includes(norm(w))));
  const bad = (c.reject ?? []).filter((w) => new RegExp(`(^|[^\\d.,])${w}([^\\d.,]|$)`).test(t));
  if (!missing.length && !bad.length) return { ok: true };
  const why = [...(missing.length ? [`faltou ${missing.map((g) => g.join("/")).join(", ")}`] : []), ...(bad.length ? [`citou ${bad.join(", ")}`] : [])];
  return { ok: false, why: why.join("; ") };
}
