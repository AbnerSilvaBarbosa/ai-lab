"use client";

import { LinkExternal01 } from "@untitledui/icons";
import { useState } from "react";
import { DECISION_ENGINES } from "@/core/decisions/catalog";
import type { EngineStatus } from "@/core/decisions/types";
import { cx } from "@/utils/cx";
import { Race, Segmented } from "./race";
import { EngineMark, useEngineStatus } from "./shared";
import { Single } from "./single";

export function DecisionsView() {
  const status = useEngineStatus();
  const [tab, setTab] = useState<"race" | "single">("race");

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 pt-[calc(var(--header-h)+1rem)] pb-16">
      <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
        <div className="max-w-3xl">
          <h1 className="text-display-xs font-semibold tracking-tight text-primary">Decisões</h1>
          <p className="mt-1 text-md text-tertiary">
            Modelos de decisão (&quot;System One&quot;) contra um LLM: a mesma mensagem de aluno, as mesmas 4 perguntas, respostas
            com probabilidade. Laya e Kev rodam na sua máquina; o Jev é o modelo fechado que criou a categoria.
          </p>
        </div>
        <Segmented
          label="Modo"
          options={[
            { value: "race", label: "Corrida" },
            { value: "single", label: "Uma mensagem" },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>

      <Engines status={status} />
      <Explainer />

      {tab === "race" ? <Race status={status} /> : <Single status={status} />}
      </div>
    </div>
  );
}

function Engines({ status }: { status: EngineStatus[] | null }) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
      {DECISION_ENGINES.map((e) => {
        const s = status?.find((x) => x.id === e.id);
        return (
          <article key={e.id} className="surface flex min-w-0 gap-3 rounded-2xl px-4 py-3.5">
            <EngineMark id={e.id} className="size-9 text-sm" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-semibold text-primary">
                {e.label}
                <span className="flex items-center gap-1 text-xs font-medium text-tertiary">
                  <span
                    aria-hidden
                    className={cx(
                      "size-2 rounded-full",
                      !s ? "bg-fg-quaternary/40" : s.online ? "bg-success-solid" : "bg-fg-quaternary",
                    )}
                  />
                  {!s ? "…" : s.online ? (e.where === "local" ? "no ar" : "pronto") : e.id === "jev" ? "sem chave" : "fora do ar"}
                </span>
                <a
                  href={e.link}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-auto text-quaternary hover:text-secondary"
                  aria-label={`Sobre ${e.label}`}
                >
                  <LinkExternal01 className="size-3.5" />
                </a>
              </p>
              <p className="mt-0.5 text-xs text-quaternary">
                {e.kind} · {e.where} · {e.license}
              </p>
              <p className="mt-1.5 line-clamp-2 text-xs text-tertiary">{e.blurb}</p>
              {s && <p className="mt-1.5 truncate font-mono text-[11px] text-quaternary" title={s.detail}>{s.detail}</p>}
            </div>
          </article>
        );
      })}
    </div>
  );
}

function Explainer() {
  const items = [
    {
      t: "O LLM escreve, o modelo de decisão escolhe",
      d: "Um LLM gera a resposta token a token, até para escrever “0.8”. O modelo de decisão olha a mensagem uma vez e dá a probabilidade de cada opção. Por isso é mais rápido e barato.",
    },
    {
      t: "Probabilidade que quer dizer algo",
      d: "Os modelos de decisão são calibrados: quando dizem 90%, acertam perto de 90% das vezes. O número do LLM é texto que ele escreveu. O Brier mede isso: quanto menor, melhor.",
    },
    {
      t: "Decidir sozinho ou pedir ajuda",
      d: "Com a probabilidade em mãos, o código decide: acima de 60% segue automático; abaixo, vai para uma pessoa (anel âmbar). “Acerto no auto” mostra o acerto só no que seria automático.",
    },
  ];
  return (
    <details className="surface group rounded-2xl" open>
      <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3 text-sm font-semibold text-primary">
        O que está sendo comparado
        <span className="text-xs font-normal text-quaternary group-open:hidden">mostrar</span>
        <span className="hidden text-xs font-normal text-quaternary group-open:inline">esconder</span>
      </summary>
      <div className="grid gap-3 px-5 pb-4 md:grid-cols-3">
        {items.map((i) => (
          <div key={i.t} className="surface-inset rounded-xl px-4 py-3">
            <p className="text-sm font-semibold text-primary">{i.t}</p>
            <p className="mt-1 text-sm text-tertiary">{i.d}</p>
          </div>
        ))}
      </div>
    </details>
  );
}
