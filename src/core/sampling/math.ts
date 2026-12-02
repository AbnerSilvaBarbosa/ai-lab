/*
 * A matemática da amostragem, igual à que roda no servidor de inferência (só que aqui, no navegador).
 *
 * O modelo devolve um "logit" por token do vocabulário. A amostragem:
 *   1. temperatura: divide os logits por T e faz softmax (T < 1 concentra, T > 1 espalha; T = 0 pega o maior);
 *   2. top-k: fica só com os K mais prováveis;
 *   3. top-p: fica com os mais prováveis até a soma chegar em P;
 *   4. min-p: corta quem tem menos que P × (probabilidade do 1º);
 *   5. renormaliza o que sobrou e sorteia.
 * Cada provedor pode aplicar os filtros numa ordem um pouco diferente; esta é a mais comum (vLLM, Hugging Face).
 *
 * Os logprobs que a API devolve são os do modelo, antes da temperatura: medimos 91,8% com T=0,2 e 91,4%
 * com T=1,5 para o mesmo token. Por isso dá para simular qualquer combinação a partir de uma chamada só.
 */

export type TokenLogprob = { token: string; logprob: number };

export type Knobs = {
  temperature: number;
  /** 0 = desligado */
  topK: number;
  /** 1 = desligado */
  topP: number;
  /** 0 = desligado */
  minP: number;
};

export const NEUTRAL: Knobs = { temperature: 1, topK: 0, topP: 1, minP: 0 };

export type Cut = "top-k" | "top-p" | "min-p";

export type ShapedToken = {
  token: string;
  /** Probabilidade original do modelo, entre os candidatos que temos */
  base: number;
  /** Depois da temperatura, antes dos cortes */
  tempered: number;
  /** Final, depois dos cortes e renormalizada (0 se cortado) */
  p: number;
  cut: Cut | null;
};

/** Aplica temperatura e filtros. A lista volta ordenada do mais para o menos provável. */
export function shape(tokens: TokenLogprob[], k: Knobs): ShapedToken[] {
  if (!tokens.length) return [];
  const sorted = [...tokens].sort((a, b) => b.logprob - a.logprob);
  const baseSum = sorted.reduce((s, t) => s + Math.exp(t.logprob), 0);
  const base = sorted.map((t) => Math.exp(t.logprob) / baseSum);

  // 1. temperatura (softmax de logprob/T; T=0 vira "pega o maior")
  let tempered: number[];
  if (k.temperature <= 0.001) {
    tempered = sorted.map((_, i) => (i === 0 ? 1 : 0));
  } else {
    const scaled = sorted.map((t) => t.logprob / k.temperature);
    const max = Math.max(...scaled);
    const exps = scaled.map((x) => Math.exp(x - max));
    const sum = exps.reduce((a, b) => a + b, 0);
    tempered = exps.map((e) => e / sum);
  }

  // 2–4. cortes, na ordem; o 1º colocado nunca é cortado
  const cut: (Cut | null)[] = sorted.map(() => null);
  if (k.topK > 0) sorted.forEach((_, i) => i >= k.topK && (cut[i] = "top-k"));
  if (k.topP < 1) {
    let acc = 0;
    sorted.forEach((_, i) => {
      if (cut[i]) return;
      if (i > 0 && acc >= k.topP) cut[i] = "top-p";
      acc += tempered[i];
    });
  }
  if (k.minP > 0) {
    const floor = k.minP * tempered[0];
    sorted.forEach((_, i) => !cut[i] && i > 0 && tempered[i] < floor && (cut[i] = "min-p"));
  }

  // 5. renormaliza o que sobrou
  const keptSum = tempered.reduce((s, p, i) => s + (cut[i] ? 0 : p), 0);
  return sorted.map((t, i) => ({
    token: t.token,
    base: base[i],
    tempered: tempered[i],
    p: cut[i] ? 0 : tempered[i] / keptSum,
    cut: cut[i],
  }));
}

/** Sorteia um índice pela probabilidade final. */
export function sample(shaped: ShapedToken[], rand: () => number = Math.random): number {
  let r = rand();
  for (let i = 0; i < shaped.length; i++) {
    r -= shaped[i].p;
    if (r <= 0 && shaped[i].p > 0) return i;
  }
  return shaped.findIndex((s) => s.p > 0);
}

/** Entropia em bits: 0 = o modelo só tem uma opção; quanto maior, mais "aberta" a escolha. */
export function entropyBits(ps: number[]) {
  return -ps.reduce((s, p) => (p > 0 ? s + p * Math.log2(p) : s), 0);
}

/** Espaço, quebra de linha e token vazio ficam visíveis. */
export function showToken(t: string) {
  if (t === "") return "∅";
  return t.replace(/ /g, "␣").replace(/\n/g, "↵").replace(/\t/g, "⇥");
}
