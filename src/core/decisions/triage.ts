import type { DecisionAnswer, DecisionItem, DecisionQuestion, QuestionSet } from "./types";

/*
 * Triagem de mensagens de alunos da "Escola Online": o caso clássico de modelo de decisão.
 * Cada mensagem tem gabarito, então dá para medir acerto, calibração e o que iria para revisão.
 * As mensagens são fictícias e foram escritas à mão, com erros de digitação, ironia e casos
 * ambíguos de propósito (marcados com `ambigua`).
 */

export const TRIAGE_QUESTIONS: QuestionSet = {
  setor: {
    type: "choice",
    instructions: "Qual setor da escola deve atender esta mensagem?",
    criteria: {
      financeiro: "cobranças, pagamentos, boletos, Pix, cartão, estornos, reembolsos e notas fiscais de compras já feitas",
      tecnico: "acesso, login, plataforma, site, app, vídeo, áudio, erros e falhas do sistema",
      pedagogico: "conteúdo das aulas, exercícios, instrutores, prazos de atividades, certificados e trancamento",
      comercial: "compra de novos cursos, preços, planos, cupons, descontos, parcerias e turmas para empresas",
    },
    labels: { financeiro: "Financeiro", tecnico: "Técnico", pedagogico: "Pedagógico", comercial: "Comercial" },
  },
  urgencia: {
    type: "score",
    instructions: "Qual a urgência para responder?",
    criteria: [
      "pode esperar: sem prazo nem bloqueio",
      "nesta semana: atrapalha, mas não há prazo para hoje",
      "hoje: o aluno está bloqueado ou tem prazo hoje ou amanhã",
    ],
  },
  quer_sair: {
    type: "noul",
    instructions: "O aluno quer cancelar, sair ou receber o dinheiro de volta?",
  },
  sentimento: {
    type: "choice",
    instructions: "Qual o sentimento do aluno na mensagem?",
    criteria: {
      positivo: "elogio, agradecimento, satisfação",
      neutro: "pergunta ou pedido sem emoção clara",
      negativo: "reclamação, irritação, frustração",
    },
    labels: { positivo: "Positivo", neutro: "Neutro", negativo: "Negativo" },
  },
};

export const TRIAGE_LABELS: Record<string, string> = {
  setor: "Setor",
  urgencia: "Urgência",
  quer_sair: "Quer sair?",
  sentimento: "Sentimento",
};

/** Rótulos curtos dos níveis de urgência (a descrição completa vai para o modelo). */
const URGENCY_SHORT = ["pode esperar", "nesta semana", "hoje"];

type G = { s: "financeiro" | "tecnico" | "pedagogico" | "comercial"; u: 0 | 1 | 2; c: boolean; m: "positivo" | "neutro" | "negativo" };
const item = (id: number, curso: string, texto: string, g: G, ambigua = false): DecisionItem => ({
  id: `m${String(id).padStart(2, "0")}`,
  curso,
  texto,
  gold: { setor: g.s, urgencia: String(g.u), quer_sair: g.c ? "sim" : "nao", sentimento: g.m },
  ...(ambigua && { ambigua }),
});

export const TRIAGE_ITEMS: DecisionItem[] = [
  item(1, "Python para Dados", "Fui cobrado duas vezes no cartão pela matrícula. Preciso do estorno de uma das cobranças hoje, senão vou cancelar tudo.", { s: "financeiro", u: 2, c: true, m: "negativo" }),
  item(2, "Excel Avançado", "Oi! Paguei o boleto ontem e o acesso ao curso ainda não foi liberado. Quanto tempo demora a compensação?", { s: "financeiro", u: 1, c: false, m: "neutro" }),
  item(3, "SQL do Zero", "Não consigo entrar na plataforma, aparece 'senha inválida' mesmo depois de redefinir. Tenho prova amanhã.", { s: "tecnico", u: 2, c: false, m: "negativo" }),
  item(4, "Power BI na Prática", "Os vídeos do módulo 3 ficam travando no celular, no computador funciona normal.", { s: "tecnico", u: 1, c: false, m: "neutro" }),
  item(5, "UX Design", "Amei o curso! A professora explica muito bem, já estou aplicando no trabalho.", { s: "pedagogico", u: 0, c: false, m: "positivo" }, true),
  item(6, "Excel Avançado", "Vocês têm desconto para turma fechada? Somos 15 pessoas da mesma empresa querendo fazer o curso.", { s: "comercial", u: 0, c: false, m: "neutro" }),
  item(7, "SQL do Zero", "No exercício 4, por que o GROUP BY precisa vir antes do HAVING? Não entendi a explicação da aula.", { s: "pedagogico", u: 0, c: false, m: "neutro" }),
  item(8, "Marketing Digital", "Quero meu dinheiro de volta. O curso não é nada do que foi prometido na página de vendas.", { s: "financeiro", u: 1, c: true, m: "negativo" }),
  item(9, "Figma Essencial", "O cupom BLACKFRIDAY não funciona no checkout, diz que expirou mas a campanha vai até domingo.", { s: "comercial", u: 1, c: false, m: "negativo" }, true),
  item(10, "Inglês para Negócios", "Concluí o curso mas o certificado não aparece para baixar.", { s: "pedagogico", u: 1, c: false, m: "negativo" }, true),
  item(11, "Gestão de Projetos", "Preciso da nota fiscal da minha matrícula para o reembolso da empresa até sexta.", { s: "financeiro", u: 1, c: false, m: "neutro" }),
  item(12, "Data Science", "Quando abre a próxima turma? Quero me inscrever.", { s: "comercial", u: 0, c: false, m: "neutro" }),
  item(13, "Python para Dados", "Pessimo. App fecha sozinho toda vez q abro a aula. Ja reinstalei 3x. Se nao resolver vou pedir reembolso", { s: "tecnico", u: 2, c: true, m: "negativo" }),
  item(14, "Marketing Digital", "Bom dia, gostaria de saber se o curso tem material em PDF para baixar.", { s: "pedagogico", u: 0, c: false, m: "neutro" }),
  item(15, "Java Orientado a Objetos", "O instrutor não responde as dúvidas no fórum há duas semanas. Estou pagando para ficar sem suporte?", { s: "pedagogico", u: 1, c: false, m: "negativo" }),
  item(16, "Power BI na Prática", "Meu Pix foi debitado mas a matrícula aparece como pendente. Segue o comprovante.", { s: "financeiro", u: 1, c: false, m: "neutro" }),
  item(17, "Gestão de Projetos", "Vocês aceitam pagamento parcelado no boleto?", { s: "comercial", u: 0, c: false, m: "neutro" }, true),
  item(18, "Inglês para Negócios", "Cancelem minha assinatura imediatamente e parem de cobrar meu cartão.", { s: "financeiro", u: 2, c: true, m: "negativo" }),
  item(19, "SQL do Zero", "Obrigado pelo suporte de ontem, consegui acessar a plataforma de novo!", { s: "tecnico", u: 0, c: false, m: "positivo" }),
  item(20, "Espanhol Básico", "A legenda das aulas está dessincronizada com o áudio a partir da aula 12.", { s: "tecnico", u: 0, c: false, m: "neutro" }),
  item(21, "Estatística Aplicada", "Estou gostando, mas achei o módulo de estatística muito corrido. Poderiam ter mais exemplos?", { s: "pedagogico", u: 0, c: false, m: "neutro" }),
  item(22, "Fotografia", "Sou professor e queria saber como funciona a parceria para publicar meu curso com vocês.", { s: "comercial", u: 0, c: false, m: "neutro" }),
  item(23, "Data Science", "URGENTE: o site está fora do ar e minha avaliação final fecha às 18h de hoje!!!", { s: "tecnico", u: 2, c: false, m: "negativo" }),
  item(24, "UX Design", "Fiz a matrícula por engano no curso errado, dá para trocar pelo de Figma sem pagar de novo?", { s: "comercial", u: 1, c: false, m: "neutro" }, true),
  item(25, "Marketing Digital", "Já é a terceira vez que mando mensagem e ninguém responde. Vou abrir reclamação no Procon e pedir estorno.", { s: "financeiro", u: 2, c: true, m: "negativo" }, true),
  item(26, "Plano Anual", "Qual a diferença entre o plano mensal e o anual? O anual dá acesso a todos os cursos?", { s: "comercial", u: 0, c: false, m: "neutro" }),
  item(27, "Python para Dados", "O quiz da aula 5 marca minha resposta como errada, mas ela está igual ao gabarito.", { s: "pedagogico", u: 1, c: false, m: "negativo" }, true),
  item(28, "Negócios Digitais", "Excelente curso, recomendei para toda a equipe. Vocês têm um nível avançado?", { s: "comercial", u: 0, c: false, m: "positivo" }),
  item(29, "Excel Avançado", "Meu cartão foi recusado três vezes tentando pagar a matrícula, mas tenho limite.", { s: "financeiro", u: 1, c: false, m: "negativo" }),
  item(30, "Figma Essencial", "A plataforma não carrega no Safari, só fica a tela branca.", { s: "tecnico", u: 1, c: false, m: "neutro" }),
  item(31, "Data Science", "Preciso trancar o curso por 3 meses por motivo de saúde. É possível manter meu progresso?", { s: "pedagogico", u: 1, c: false, m: "neutro" }),
  item(32, "Plano Anual", "Achei caro demais pelo que entrega. Não vou renovar no ano que vem.", { s: "comercial", u: 0, c: true, m: "negativo" }, true),
  item(33, "Gestão de Projetos", "Como faço para emitir a segunda via do boleto? O primeiro venceu.", { s: "financeiro", u: 1, c: false, m: "neutro" }),
  item(34, "Data Science", "Esse curso mudou minha carreira, consegui minha primeira vaga como analista de dados! Obrigada!", { s: "pedagogico", u: 0, c: false, m: "positivo" }, true),
  item(35, "Java Orientado a Objetos", "Quando eu acesso pelo app aparece que não tenho nenhum curso, mas no site aparecem todos.", { s: "tecnico", u: 1, c: false, m: "neutro" }),
  item(36, "Excel Avançado", "vcs tem curso de excel pra iniciante? quanto custa?", { s: "comercial", u: 0, c: false, m: "neutro" }),
  item(37, "Espanhol Básico", "Recebi um e-mail de cobrança de um curso que eu nunca comprei. Isso é golpe?", { s: "financeiro", u: 1, c: false, m: "negativo" }),
  item(38, "Java Orientado a Objetos", "Gostaria de sugerir um curso de Kotlin. Tem previsão?", { s: "pedagogico", u: 0, c: false, m: "neutro" }, true),
  item(39, "Marketing Digital", "O áudio da aula 7 está muito baixo, quase não dá para ouvir.", { s: "tecnico", u: 0, c: false, m: "neutro" }),
  item(40, "Python para Dados", "Se até amanhã não liberarem meu acesso eu cancelo e peço o dinheiro de volta.", { s: "tecnico", u: 2, c: true, m: "negativo" }, true),
  item(41, "Estatística Aplicada", "Perdi o prazo da atividade avaliativa por causa de uma internação. Posso fazer depois?", { s: "pedagogico", u: 1, c: false, m: "neutro" }),
  item(42, "Figma Essencial", "Quero usar o cupom ALUNO20 no segundo curso, ele vale para qualquer um?", { s: "comercial", u: 0, c: false, m: "neutro" }),
  item(43, "UX Design", "Meu reembolso foi aprovado há 15 dias e até agora o dinheiro não voltou.", { s: "financeiro", u: 1, c: true, m: "negativo" }),
  item(44, "Marketing Digital", "A aula ao vivo de hoje vai ficar gravada? Não vou conseguir assistir no horário.", { s: "pedagogico", u: 1, c: false, m: "neutro" }),
  item(45, "Power BI na Prática", "Tudo certo por aqui, só queria confirmar que minha matrícula foi efetivada.", { s: "financeiro", u: 0, c: false, m: "neutro" }, true),
  item(46, "Inglês para Negócios", "Que vergonha, cobram caro e o certificado vem com meu nome errado. Corrijam ou quero reembolso.", { s: "pedagogico", u: 1, c: true, m: "negativo" }, true),
  item(47, "SQL do Zero", "O botão de 'próxima aula' não funciona, tenho que voltar para o menu toda vez. Irritante.", { s: "tecnico", u: 0, c: false, m: "negativo" }),
  item(48, "Plano Anual", "Posso pagar a renovação com Pix e ganhar desconto?", { s: "comercial", u: 0, c: false, m: "neutro" }),
];

/** Texto que o modelo recebe (o "estado"). */
export const stateOf = (i: Pick<DecisionItem, "curso" | "texto">) =>
  i.curso ? `Curso: ${i.curso}\nMensagem do aluno: ${i.texto}` : i.texto;

/** Rótulo legível de uma opção (para a tela). */
export function optionLabel(q: DecisionQuestion, key: string) {
  if (q.type === "choice") return q.labels?.[key] ?? key;
  if (q.type === "score") return URGENCY_SHORT[Number(key)] ?? q.criteria[Number(key)] ?? key;
  return key === "sim" ? "sim" : "não";
}

/** Chaves das opções na ordem da pergunta. */
export function optionKeys(q: DecisionQuestion): string[] {
  if (q.type === "choice") return Object.keys(q.criteria);
  if (q.type === "score") return q.criteria.map((_, i) => String(i));
  return ["sim", "nao"];
}

/** Brier da pergunta: soma de (p - acertou)² nas opções. 0 = perfeito e confiante; quanto menor, melhor. */
export function brier(a: DecisionAnswer, gold: string) {
  return a.options.reduce((s, o) => s + (o.p - (o.key === gold ? 1 : 0)) ** 2, 0);
}
