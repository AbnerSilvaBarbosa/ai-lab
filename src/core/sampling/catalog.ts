/*
 * Parâmetros de geração (tela /parametros).
 * Nomes, intervalos e padrões conferidos em https://openrouter.ai/docs/api_reference/parameters (01/12/2026).
 */

/** Modelo da tela: barato (US$ 0,03/M de saída), devolve top_logprobs e aceita todos os parâmetros de amostragem. */
export const SAMPLING_MODEL = "mistralai/mistral-nemo";

export type GenParams = {
  temperature?: number;
  top_p?: number;
  top_k?: number;
  min_p?: number;
  frequency_penalty?: number;
  presence_penalty?: number;
  repetition_penalty?: number;
  max_tokens?: number;
  seed?: number;
  stop?: string[];
};

/** Prompts com distribuição "aberta" no 1º token: bons para ver a temperatura agir. */
export const TOKEN_PROMPTS = [
  "Escolha um número de 1 a 10. Só o número.",
  "Invente um nome para um gato. Só o nome.",
  "Dê um título curto para um curso online de programação. Só o título.",
  "Diga o nome de uma fruta. Só a palavra.",
  "Qual é a capital do Brasil? Só o nome.",
];

export const COMPARE_PROMPTS = [
  "Escreva um slogan curto para um curso online de Python para iniciantes.",
  "Liste 5 ideias de nome para uma plataforma de cursos de dados.",
  "Escreva uma mensagem curta convidando um aluno que sumiu a voltar para o curso.",
  "Explique em 2 frases o que é uma variável em programação.",
];

export type Preset = { id: string; label: string; why: string; params: GenParams };

export const PRESETS: Preset[] = [
  { id: "robot", label: "Robô", why: "Sempre o token mais provável. Mesma pergunta, mesma resposta (quase sempre).", params: { temperature: 0 } },
  { id: "balanced", label: "Equilibrado", why: "O padrão de chat: varia um pouco, sem sair do assunto.", params: { temperature: 0.7, top_p: 0.9 } },
  {
    id: "creative",
    label: "Criativo",
    why: "Mais variedade, e a penalidade de presença empurra para palavras novas. (Com temperatura 1,2 o Nemo já soltou lixo em 1 de 3 no nosso teste.)",
    params: { temperature: 1, top_p: 0.9, presence_penalty: 0.4 },
  },
  { id: "wild", label: "Sem freio", why: "Temperatura quase no máximo e nenhum corte: tokens improváveis entram e o texto desanda.", params: { temperature: 1.9 } },
  {
    id: "wild-minp",
    label: "Sem freio + min-p",
    why: "A mesma temperatura, mas o min-p corta o que for menos de 10% do favorito. O texto volta a fazer sentido.",
    params: { temperature: 1.9, min_p: 0.1 },
  },
];

export type ParamDoc = {
  key: string;
  /** nome no AI SDK (streamText/generateText); null = só via providerOptions.openrouter */
  sdk: string | null;
  label: string;
  range: string;
  /** padrão convencional (o OpenRouter não injeta: sem o campo, vale o padrão do provedor) */
  default: string;
  what: string;
  when: string;
  example: string;
};

export const PARAM_DOCS: ParamDoc[] = [
  {
    key: "temperature",
    sdk: "temperature",
    label: "Temperatura",
    range: "0 a 2",
    default: "1",
    what: "Achata ou afia a distribuição antes do sorteio. Abaixo de 1 o favorito fica mais favorito; acima de 1 os azarões ganham chance. Em 0, sempre o mais provável.",
    when: "0–0,2 para SQL, extração, classificação e código. 0,5–0,8 para chat. 1–1,3 para ideias e textos criativos. Acima de 1,5 o texto costuma desandar.",
    example: "Gerar o SQL do “quantos alunos temos?”: temperature 0, para a mesma pergunta sempre virar a mesma consulta.",
  },
  {
    key: "top_p",
    sdk: "topP",
    label: "Top-p (nucleus)",
    range: "0 a 1",
    default: "1 (desligado)",
    what: "Fica só com os tokens mais prováveis até a soma das probabilidades chegar em P. É um corte dinâmico: quando o modelo está confiante sobram poucos; quando está em dúvida, sobram muitos.",
    when: "0,9–0,95 junto com uma temperatura média ou alta, para cortar a cauda de tokens absurdos. Mexa na temperatura OU no top-p, não nos dois ao mesmo tempo, até entender o efeito de cada um.",
    example: "Gerador de slogans: temperature 1,1 + top_p 0,92. Criativo, mas sem palavras sem sentido.",
  },
  {
    key: "top_k",
    sdk: "topK",
    label: "Top-k",
    range: "0 ou mais",
    default: "0 (desligado)",
    what: "Fica só com os K tokens mais prováveis, não importa a probabilidade deles. top_k 1 é o mesmo que temperatura 0.",
    when: "Pouco usado sozinho: K fixo corta demais quando o modelo está em dúvida e de menos quando está seguro. A OpenAI nem aceita. Útil como trava extra (top_k 40) em modelos abertos.",
    example: "Sugestão de autocompletar com 3 opções: top_k 3 e peça 3 respostas.",
  },
  {
    key: "min_p",
    sdk: null,
    label: "Min-p",
    range: "0 a 1",
    default: "0 (desligado)",
    what: "Corta todo token com probabilidade menor que P × (probabilidade do favorito). Se o favorito tem 60% e min_p é 0,1, sai quem tiver menos de 6%.",
    when: "O melhor parceiro de temperatura alta: com min_p 0,05–0,1 dá para usar temperatura 1,5+ sem o texto virar lixo. Só modelos abertos (vLLM, llama.cpp); a OpenAI e a Anthropic não têm.",
    example: "Brainstorm de nomes de curso: temperature 1,6 + min_p 0,1.",
  },
  {
    key: "top_a",
    sdk: null,
    label: "Top-a",
    range: "0 a 1",
    default: "0 (desligado)",
    what: "Parecido com o min-p, mas o corte é A × (probabilidade do favorito)². Quando o favorito é muito forte, corta mais.",
    when: "Raro. Poucos provedores aceitam; prefira o min-p.",
    example: "—",
  },
  {
    key: "frequency_penalty",
    sdk: "frequencyPenalty",
    label: "Penalidade de frequência",
    range: "-2 a 2",
    default: "0",
    what: "Tira pontos de cada token na proporção de quantas vezes ele já apareceu. Quanto mais repetido, menos chance de aparecer de novo.",
    when: "0,3–0,8 em textos longos que começam a repetir frases ou palavras. Negativo incentiva repetir (raro).",
    example: "Resumo de 10 aulas que repetia “nesta aula” em toda linha: frequency_penalty 0,5.",
  },
  {
    key: "presence_penalty",
    sdk: "presencePenalty",
    label: "Penalidade de presença",
    range: "-2 a 2",
    default: "0",
    what: "Tira um valor fixo de todo token que já apareceu pelo menos uma vez, não importa quantas. Empurra o modelo para assuntos e palavras novas.",
    when: "0,3–1 em listas de ideias, para não sair a mesma ideia com outras palavras.",
    example: "“Liste 10 temas de aula”: presence_penalty 0,6 deixa a lista mais variada.",
  },
  {
    key: "repetition_penalty",
    sdk: null,
    label: "Penalidade de repetição",
    range: "0 a 2",
    default: "1 (desligado)",
    what: "A versão dos modelos abertos: divide a chance de qualquer token que já apareceu (no prompt ou na resposta). Acima de 1 penaliza.",
    when: "1,05–1,15 em modelos abertos pequenos que entram em loop. Acima de 1,3 o texto perde palavras pequenas (“de”, “o”) e fica estranho.",
    example: "Modelo de 8B repetindo “e então, e então”: repetition_penalty 1,1.",
  },
  {
    key: "max_tokens",
    sdk: "maxOutputTokens",
    label: "Máximo de tokens",
    range: "1 ou mais",
    default: "o máximo do modelo",
    what: "Teto da resposta. Chegou nele, o modelo para no meio (finish_reason: length). Em modelos que raciocinam, o raciocínio também conta.",
    when: "Sempre defina: evita resposta gigante e o OpenRouter reserva crédito pelo máximo. O chat do lab limita pelo MAX_OUTPUT_TOKENS (padrão 4096).",
    example: "Título de aula: max_tokens 20. Resumo: 300. Agente com ferramentas: 4096.",
  },
  {
    key: "stop",
    sdk: "stopSequences",
    label: "Sequências de parada",
    range: "lista de textos",
    default: "nenhuma",
    what: "Para a geração assim que o modelo escreve um desses textos (ele não entra na resposta).",
    when: "Para cortar formatos: parar no fim da primeira linha, antes de uma próxima pergunta, no fim de um bloco.",
    example: "Gerar só uma linha de CSV: stop [\"\\n\"].",
  },
  {
    key: "seed",
    sdk: "seed",
    label: "Semente",
    range: "inteiro",
    default: "aleatória",
    what: "Fixa o gerador de números aleatórios do sorteio: mesma semente + mesmos parâmetros = mesma resposta, mesmo com temperatura alta.",
    when: "Testes e avaliações reproduzíveis. Não é garantido em todo provedor (lotes e GPUs diferentes mudam o resultado).",
    example: "Comparar duas versões de prompt com seed 42 nas duas, para a diferença vir do prompt e não do sorteio.",
  },
  {
    key: "logit_bias",
    sdk: null,
    label: "Viés de token",
    range: "-100 a 100 por token",
    default: "nenhum",
    what: "Soma um valor ao logit de tokens específicos (pelo id no tokenizer do modelo). -100 proíbe, 100 obriga.",
    when: "Proibir uma palavra ou forçar um formato. Depende do tokenizer de cada modelo, então quebra quando você troca de modelo.",
    example: "Classificador sim/não: dar +5 aos tokens de “sim” e “não” para ele não escrever outra coisa.",
  },
  {
    key: "logprobs / top_logprobs",
    sdk: null,
    label: "Probabilidades dos tokens",
    range: "true + 0 a 20",
    default: "desligado",
    what: "Não muda a resposta: devolve a probabilidade de cada token gerado e dos 20 candidatos de cada posição. É o que alimenta o laboratório de token desta tela.",
    when: "Medir confiança (um classificador que diz “sim” com 51% é diferente de 99%), detectar alucinação, montar autocompletar.",
    example: "Triagem de mensagens: se a probabilidade do setor escolhido for menor que 60%, manda para uma pessoa (a mesma ideia da tela Decisões).",
  },
];

/** Receitas: ponto de partida por tipo de tarefa. */
export const RECIPES = [
  { task: "SQL, extração de dados, JSON", params: "temperature 0", why: "Uma resposta certa; variar só traz erro." },
  { task: "Classificação / triagem", params: "temperature 0 + logprobs", why: "Use a probabilidade como confiança." },
  { task: "Código", params: "temperature 0–0,2", why: "Pouca variação, mas sem travar em loop." },
  { task: "Chat de suporte ao aluno", params: "temperature 0,5 + top_p 0,9", why: "Natural, sem inventar." },
  { task: "Texto de marketing, e-mail", params: "temperature 0,9 + top_p 0,95", why: "Variedade com controle." },
  { task: "Brainstorm de ideias", params: "temperature 1–1,2 + presence_penalty 0,5 (ou min_p 0,1)", why: "Ideias diferentes entre si. Teste no seu modelo: alguns desandam antes." },
  { task: "Testes e avaliações", params: "seed fixa + mesmos parâmetros", why: "Resultado reproduzível." },
];
