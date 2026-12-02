"use client";

import { Compare } from "./compare";
import { Guide } from "./guide";
import { TokenLab } from "./token-lab";

export function SamplingView() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 pt-[calc(var(--header-h)+1rem)] pb-16">
        <div className="max-w-3xl pt-2">
          <h1 className="text-display-xs font-semibold tracking-tight text-primary">Parâmetros</h1>
          <p className="mt-1 text-md text-tertiary">
            Temperatura, top-p, top-k, min-p, penalidades, semente e o resto: o que cada um faz com a resposta, mostrado com as
            probabilidades de verdade de um modelo, respostas lado a lado e exemplos de quando usar.
          </p>
        </div>

        <ol className="grid gap-2.5 md:grid-cols-4">
          {[
            ["1", "O modelo dá uma nota", "Para cada token possível (pedaço de palavra), um número: o logit."],
            ["2", "Vira probabilidade", "O softmax transforma as notas em chances que somam 100%. A temperatura entra aqui."],
            ["3", "Cortes", "Top-k, top-p e min-p tiram os candidatos fracos. Penalidades tiram pontos de quem já apareceu."],
            ["4", "Sorteio", "Um token sai, entra no texto e tudo se repete para o próximo, até o fim ou o max_tokens."],
          ].map(([n, t, d]) => (
            <li key={n} className="surface flex gap-3 rounded-2xl px-4 py-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-solid text-xs font-bold text-white">{n}</span>
              <span>
                <span className="block text-sm font-semibold text-primary">{t}</span>
                <span className="text-xs text-tertiary">{d}</span>
              </span>
            </li>
          ))}
        </ol>

        <TokenLab />
        <Compare />
        <Guide />
      </div>
    </div>
  );
}
