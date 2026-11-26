import { REVIEW_THRESHOLD } from "./catalog";
import { optionKeys, optionLabel } from "./triage";
import type { DecisionAnswer, DecisionQuestion, QuestionSet } from "./types";

/*
 * Resposta crua de um motor -> DecisionAnswer. Vale para o protocolo System One
 * (`{choice|score|noul, probabilities}`) e para o LLM, que devolve só `probabilities`.
 */

export type RawAnswer = {
  choice?: string;
  score?: number;
  noul?: number;
  probabilities?: Record<string, number>;
  route?: string;
  abstain?: boolean;
};

function normalized(keys: string[], probs: Record<string, number> | undefined) {
  const vals = keys.map((k) => Math.max(0, Number(probs?.[k] ?? 0)) || 0);
  const sum = vals.reduce((a, b) => a + b, 0);
  return sum > 0 ? vals.map((v) => v / sum) : vals.map(() => 1 / keys.length);
}

export function toAnswer(q: DecisionQuestion, raw: RawAnswer): DecisionAnswer {
  const keys = optionKeys(q);
  const ps =
    q.type === "noul" && typeof raw.noul === "number"
      ? [raw.noul, 1 - raw.noul]
      : normalized(keys, raw.probabilities);
  const options = keys.map((key, i) => ({ key, label: optionLabel(q, key), p: ps[i] }));
  const best = options.reduce((a, b) => (b.p > a.p ? b : a));
  // choice: confia na escolha do motor quando ela é uma opção válida; score/noul: a mais provável.
  const pick = q.type === "choice" && raw.choice && keys.includes(raw.choice) ? raw.choice : best.key;
  const confidence = options.find((o) => o.key === pick)!.p;
  const score =
    q.type === "score" ? (typeof raw.score === "number" ? raw.score : options.reduce((s, o, i) => s + i * o.p, 0)) : undefined;

  const modelRoute = raw.route === "auto" || raw.route === "review" ? raw.route : raw.abstain ? "review" : undefined;
  return {
    type: q.type,
    pick,
    options,
    confidence,
    ...(score != null && { score }),
    route: modelRoute ?? (confidence < REVIEW_THRESHOLD ? "review" : "auto"),
    routeBy: modelRoute ? "modelo" : "lab",
  };
}

export function toAnswers(questions: QuestionSet, raw: Record<string, RawAnswer | undefined>) {
  const out: Record<string, DecisionAnswer> = {};
  for (const [id, q] of Object.entries(questions)) {
    if (raw[id]) out[id] = toAnswer(q, raw[id]!);
  }
  return out;
}

/** Perguntas no formato do protocolo (sem os campos que só a tela usa). */
export function wireQuestions(questions: QuestionSet) {
  return Object.fromEntries(
    Object.entries(questions).map(([id, q]) => [
      id,
      q.type === "noul"
        ? { type: q.type, instructions: q.instructions }
        : { type: q.type, instructions: q.instructions, criteria: q.criteria },
    ]),
  );
}
