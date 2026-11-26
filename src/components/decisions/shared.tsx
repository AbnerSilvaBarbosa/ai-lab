"use client";

import { AlertTriangle, CheckCircle, XCircle } from "@untitledui/icons";
import { useEffect, useState } from "react";
import { fmtMs } from "@/components/observability/fmt";
import { DECISION_ENGINES, type DecisionEngineId } from "@/core/decisions/catalog";
import { TRIAGE_LABELS, TRIAGE_QUESTIONS, brier } from "@/core/decisions/triage";
import type { DecisionAnswer, DecisionItem, DecisionRun, EngineStatus } from "@/core/decisions/types";
import { useSettings } from "@/lib/settings-store";
import { cx } from "@/utils/cx";

/* ------------------------------------------------------------------ Estado dos motores */

export function useEngineStatus() {
  const { model } = useSettings();
  const [status, setStatus] = useState<EngineStatus[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch(`/api/decisions/engines?model=${encodeURIComponent(model)}`)
        .then((r) => r.json())
        .then((s: EngineStatus[]) => alive && setStatus(s))
        .catch(() => {});
    load();
    const id = setInterval(load, 10_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [model]);
  return status;
}

export const engineInfo = (id: string) => DECISION_ENGINES.find((e) => e.id === id)!;

export function EngineMark({ id, className }: { id: string; className?: string }) {
  const e = engineInfo(id);
  return (
    <span
      aria-hidden
      className={cx(
        "grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold",
        e.kind === "LLM" ? "bg-tertiary text-secondary" : "bg-brand-solid text-white",
        className,
      )}
    >
      {e.mark}
    </span>
  );
}

/** Relógio que anda enquanto `active` (10 quadros por segundo bastam para um cronômetro). */
export function useNow(active: boolean) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

/* ------------------------------------------------------------------ Barras de probabilidade */

/**
 * Uma pergunta: cada opção com a sua barra. A escolhida é sólida; o gabarito leva um ✓ com rótulo
 * (cor nunca sozinha). Um tom só: a cor diz "probabilidade", não qual opção é qual.
 */
export function ProbBars({ answer, gold, compact }: { answer: DecisionAnswer; gold?: string; compact?: boolean }) {
  return (
    <ul className={cx("space-y-1", compact && "space-y-0.5")}>
      {answer.options.map((o) => {
        const picked = o.key === answer.pick;
        const isGold = gold != null && o.key === gold;
        return (
          <li key={o.key} className="grid grid-cols-[minmax(0,5.5rem)_1fr_2.6rem] items-center gap-2 text-xs">
            <span className={cx("flex min-w-0 items-center gap-1", picked ? "font-semibold text-primary" : "text-tertiary")}>
              <span className="truncate">{o.label}</span>
              {isGold && (
                <span title="gabarito" className="shrink-0 text-fg-success-primary">
                  <CheckCircle className="size-3" aria-label="gabarito" />
                </span>
              )}
            </span>
            <span className="relative h-2.5 overflow-hidden rounded-full bg-secondary_alt">
              <span
                className={cx(
                  "dec-bar absolute inset-y-0 left-0 rounded-full",
                  picked ? "bg-brand-solid" : "bg-fg-quaternary/45",
                )}
                style={{ width: `${Math.max(o.p * 100, o.p > 0 ? 2 : 0)}%` }}
              />
            </span>
            <span className={cx("text-right tabular-nums", picked ? "font-semibold text-secondary" : "text-quaternary")}>
              {Math.round(o.p * 100)}%
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Selo da rota: decide sozinho ou manda para revisão (ícone + texto, não só cor). */
export function RouteBadge({ answer }: { answer: DecisionAnswer }) {
  if (answer.route === "auto") return null;
  return (
    <span
      title={answer.routeBy === "modelo" ? "o próprio modelo pediu revisão" : "confiança abaixo de 60% (regra do lab)"}
      className="inline-flex items-center gap-1 rounded-full bg-warning-primary px-1.5 py-0.5 text-[11px] font-medium text-warning-primary"
    >
      <AlertTriangle className="size-3" />
      revisar
    </span>
  );
}

export function Verdict({ answer, gold }: { answer: DecisionAnswer; gold?: string }) {
  if (gold == null) return null;
  return answer.pick === gold ? (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success-primary">
      <CheckCircle className="size-3.5" /> acertou
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-error-primary">
      <XCircle className="size-3.5" /> errou
    </span>
  );
}

/* ------------------------------------------------------------------ Grade: motores × perguntas */

export type CellState = { status: "pending" | "running" | "done" | "skipped"; run?: DecisionRun; startedAt?: number };

/**
 * Como cada motor decidiu UMA mensagem: uma coluna por motor (com o tempo), uma linha por pergunta
 * (com as barras). Enquanto o motor pensa, o cronômetro anda.
 */
export function DecisionGrid({
  engines,
  cells,
  gold,
}: {
  engines: DecisionEngineId[];
  cells: Partial<Record<string, CellState>>;
  gold?: Record<string, string>;
}) {
  const running = engines.some((e) => cells[e]?.status === "running");
  const now = useNow(running);
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, 15.5rem), 1fr))` }}>
      {engines.map((id) => {
        const cell = cells[id];
        const run = cell?.run;
        const e = engineInfo(id);
        const elapsed = cell?.status === "running" && cell.startedAt ? now - cell.startedAt : run?.ms;
        return (
          <section key={id} className="surface-inset flex min-w-0 flex-col rounded-xl">
            <header className="flex items-center gap-2 border-b border-secondary/70 px-3 py-2.5">
              <EngineMark id={id} />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-primary">{e.label}</p>
                <p className="truncate text-[11px] text-quaternary">
                  {e.kind} · {e.where}
                </p>
              </div>
              <span
                className={cx(
                  "ml-auto shrink-0 font-mono text-sm font-semibold tabular-nums",
                  cell?.status === "running" ? "text-brand-secondary" : "text-secondary",
                )}
              >
                {cell?.status === "skipped" ? "—" : elapsed != null ? fmtMs(elapsed) : "—"}
              </span>
            </header>
            <div className="flex-1 space-y-3 px-3 py-3">
              {cell?.status === "running" && !run && <Thinking />}
              {cell?.status === "skipped" && <p className="text-xs text-quaternary">Não rodou nesta corrida (limite do LLM).</p>}
              {!cell && <p className="text-xs text-quaternary">Aguardando.</p>}
              {run && !run.ok && <p className="rounded-lg bg-error-primary px-2.5 py-2 text-xs text-error-primary">{run.error}</p>}
              {run?.ok &&
                Object.entries(TRIAGE_QUESTIONS).map(([qid]) => {
                  const a = run.answers[qid];
                  if (!a) return null;
                  return (
                    <div key={qid}>
                      <div className="mb-1 flex items-center gap-2">
                        <span className="text-xs font-semibold text-secondary">{TRIAGE_LABELS[qid]}</span>
                        <RouteBadge answer={a} />
                        <span className="ml-auto">
                          <Verdict answer={a} gold={gold?.[qid]} />
                        </span>
                      </div>
                      <ProbBars answer={a} gold={gold?.[qid]} />
                    </div>
                  );
                })}
            </div>
            {run?.ok && (
              <footer className="flex flex-wrap gap-x-3 gap-y-0.5 border-t border-secondary/70 px-3 py-2 text-[11px] text-quaternary tabular-nums">
                {run.modelMs != null && <span>modelo {fmtMs(run.modelMs)}</span>}
                {run.usage && (
                  <span>
                    {run.usage.input} tok entrada{run.usage.output ? ` · ${run.usage.output} saída` : ""}
                  </span>
                )}
                <span className="truncate">{run.model}</span>
              </footer>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Thinking() {
  return (
    <div className="space-y-2" aria-label="decidindo">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="space-y-1">
          <span className="block h-2.5 w-20 animate-pulse rounded bg-secondary_alt" />
          <span className="block h-2.5 animate-pulse rounded-full bg-secondary_alt" style={{ animationDelay: `${i * 120}ms` }} />
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Métricas de uma raia */

export type LaneStats = {
  done: number;
  total: number;
  errors: number;
  p50: number | null;
  p95: number | null;
  answered: number;
  correct: number;
  review: number;
  autoTotal: number;
  autoCorrect: number;
  brier: number | null;
  perQuestion: Record<string, { correct: number; total: number }>;
  tokensOut: number;
};

const pct = (xs: number[], q: number) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

export function laneStats(items: DecisionItem[], cells: Record<string, CellState>): LaneStats {
  const st: LaneStats = {
    done: 0,
    total: 0,
    errors: 0,
    p50: null,
    p95: null,
    answered: 0,
    correct: 0,
    review: 0,
    autoTotal: 0,
    autoCorrect: 0,
    brier: null,
    perQuestion: Object.fromEntries(Object.keys(TRIAGE_QUESTIONS).map((q) => [q, { correct: 0, total: 0 }])),
    tokensOut: 0,
  };
  const ms: number[] = [];
  let brierSum = 0;
  for (const it of items) {
    const c = cells[it.id];
    if (!c || c.status === "skipped") continue;
    st.total++;
    if (c.status !== "done" || !c.run) continue;
    st.done++;
    if (!c.run.ok) {
      st.errors++;
      continue;
    }
    ms.push(c.run.ms);
    st.tokensOut += c.run.usage?.output ?? 0;
    for (const [qid, a] of Object.entries(c.run.answers)) {
      const g = it.gold[qid];
      if (g == null) continue;
      const ok = a.pick === g;
      st.answered++;
      st.correct += +ok;
      st.perQuestion[qid].total++;
      st.perQuestion[qid].correct += +ok;
      brierSum += brier(a, g);
      if (a.route === "review") st.review++;
      else {
        st.autoTotal++;
        st.autoCorrect += +ok;
      }
    }
  }
  st.p50 = pct(ms, 0.5);
  st.p95 = pct(ms, 0.95);
  st.brier = st.answered ? brierSum / st.answered : null;
  return st;
}

export const ratio = (a: number, b: number) => (b ? a / b : null);
export const fmtPct = (v: number | null) => (v == null ? "—" : `${Math.round(v * 100)}%`);
