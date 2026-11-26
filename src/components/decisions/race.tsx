"use client";

import { Flag01, PlayCircle, StopCircle } from "@untitledui/icons";
import { useRef, useState } from "react";
import { fmtMs } from "@/components/observability/fmt";
import { DECISION_ENGINES, type DecisionEngineId } from "@/core/decisions/catalog";
import { TRIAGE_ITEMS, TRIAGE_LABELS, TRIAGE_QUESTIONS } from "@/core/decisions/triage";
import type { DecisionItem, DecisionRun, EngineStatus } from "@/core/decisions/types";
import { getSettings } from "@/lib/settings-store";
import { cx } from "@/utils/cx";
import { ItemDrawer } from "./item-drawer";
import { EngineMark, engineInfo, fmtPct, laneStats, ratio, useNow, type CellState } from "./shared";

/*
 * Corrida: as mesmas mensagens, ao mesmo tempo, em cada motor. Cada quadradinho é uma mensagem
 * e as 4 partes dele são as 4 perguntas. Dá para sentir a velocidade (os quadradinhos enchendo)
 * e clicar em qualquer um para ver como cada motor decidiu.
 */

type Lane = { cells: Record<string, CellState>; startedAt?: number; finishedAt?: number };

const SIZES = [12, 24, 48] as const;
const LLM_LIMITS = [6, 12, 0] as const; // 0 = todas

export function Race({ status }: { status: EngineStatus[] | null }) {
  const online = (id: string) => status?.find((s) => s.id === id)?.online ?? false;
  const [n, setN] = useState<(typeof SIZES)[number]>(24);
  const [llmLimit, setLlmLimit] = useState<(typeof LLM_LIMITS)[number]>(6);
  const [picked, setPicked] = useState<Set<DecisionEngineId>>(new Set(["laya", "kev", "jev", "llm"]));
  const [lanes, setLanes] = useState<Partial<Record<DecisionEngineId, Lane>>>({});
  const [items, setItems] = useState<DecisionItem[]>([]);
  const [running, setRunning] = useState(false);
  const [warming, setWarming] = useState(false);
  const [order, setOrder] = useState<DecisionEngineId[]>([]);
  const [open, setOpen] = useState<DecisionItem | null>(null);
  const abort = useRef<AbortController | null>(null);
  const now = useNow(running);

  const engines = DECISION_ENGINES.map((e) => e.id).filter((id) => picked.has(id) && online(id));

  const patchCell = (e: DecisionEngineId, id: string, cell: CellState) =>
    setLanes((prev) => ({ ...prev, [e]: { ...prev[e]!, cells: { ...prev[e]!.cells, [id]: cell } } }));
  const patchLane = (e: DecisionEngineId, patch: Partial<Lane>) => setLanes((prev) => ({ ...prev, [e]: { ...prev[e]!, ...patch } }));

  async function runLane(e: DecisionEngineId, todo: DecisionItem[], signal: AbortSignal, runId: string) {
    patchLane(e, { startedAt: performance.now() });
    let next = 0;
    const model = getSettings().model;
    const worker = async () => {
      while (next < todo.length && !signal.aborted) {
        const it = todo[next++];
        patchCell(e, it.id, { status: "running", startedAt: performance.now() });
        let run: DecisionRun;
        try {
          const res = await fetch("/api/decisions", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ engine: e, itemId: it.id, runId, model }),
            signal,
          });
          run = await res.json();
        } catch (err) {
          if (signal.aborted) return patchCell(e, it.id, { status: "pending" });
          run = { engine: e, model: "", ok: false, ms: 0, answers: {}, error: err instanceof Error ? err.message : String(err) };
        }
        patchCell(e, it.id, { status: "done", run });
      }
    };
    await Promise.all(Array.from({ length: engineInfo(e).concurrency }, worker));
    if (!signal.aborted) {
      patchLane(e, { finishedAt: performance.now() });
      setOrder((o) => [...o, e]);
    }
  }

  async function start() {
    const list = TRIAGE_ITEMS.slice(0, n);
    const ctrl = new AbortController();
    abort.current = ctrl;
    const runId = `corrida-${Date.now()}`;
    const plan = engines.map((e) => {
      const limit = e === "llm" && llmLimit ? llmLimit : list.length;
      return { e, todo: list.slice(0, limit), skipped: list.slice(limit) };
    });
    setItems(list);
    setOrder([]);
    setLanes(
      Object.fromEntries(
        plan.map(({ e, todo, skipped }) => [
          e,
          {
            cells: Object.fromEntries([
              ...todo.map((i) => [i.id, { status: "pending" } as CellState]),
              ...skipped.map((i) => [i.id, { status: "skipped" } as CellState]),
            ]),
          },
        ]),
      ),
    );
    setRunning(true);
    // Aquecimento: a 1ª chamada de um modelo local carrega pesos e compila (segundos). Fora da conta,
    // e todos largam juntos depois.
    setWarming(true);
    await Promise.all(
      plan
        .filter(({ e }) => engineInfo(e).where === "local")
        .map(({ e }) =>
          fetch("/api/decisions", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ engine: e, texto: "Oi, tudo bem? Só testando.", warmup: true }),
            signal: ctrl.signal,
          }).catch(() => {}),
        ),
    );
    setWarming(false);
    if (ctrl.signal.aborted) return;
    await Promise.all(plan.map(({ e, todo }) => runLane(e, todo, ctrl.signal, runId)));
    setRunning(false);
  }

  function stop() {
    abort.current?.abort();
    setRunning(false);
    setWarming(false);
  }

  const laneIds = (Object.keys(lanes) as DecisionEngineId[]).filter((e) => lanes[e]);
  const totalDone = laneIds.reduce((s, e) => s + Object.values(lanes[e]!.cells).filter((c) => c.status === "done").length, 0);

  return (
    <div className="space-y-4">
      {/* ------------------------------------------------ Controles */}
      <section className="surface flex flex-wrap items-end gap-x-6 gap-y-4 rounded-2xl px-5 py-4">
        <Field label="Mensagens">
          <Segmented label="Mensagens" options={SIZES.map((s) => ({ value: s, label: String(s) }))} value={n} onChange={setN} disabled={running} />
        </Field>
        <Field label="LLM decide só as primeiras" hint="modelo grátis: ~20 s e limite por minuto">
          <Segmented
            label="Mensagens que o LLM decide"
            options={LLM_LIMITS.map((s) => ({ value: s, label: s ? String(s) : "todas" }))}
            value={llmLimit}
            onChange={setLlmLimit}
            disabled={running}
          />
        </Field>
        <Field label="Motores">
          <div className="flex flex-wrap gap-1.5">
            {DECISION_ENGINES.map((e) => {
              const on = picked.has(e.id);
              const ok = online(e.id);
              return (
                <button
                  key={e.id}
                  aria-pressed={on && ok}
                  disabled={!ok || running}
                  title={ok ? undefined : status?.find((s) => s.id === e.id)?.detail}
                  onClick={() =>
                    setPicked((p) => {
                      const s = new Set(p);
                      if (s.has(e.id)) s.delete(e.id);
                      else s.add(e.id);
                      return s;
                    })
                  }
                  className={cx(
                    "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium outline-brand transition-colors focus-visible:outline-2 disabled:cursor-not-allowed",
                    on && ok ? "bg-brand-primary_alt text-brand-secondary ring-1 ring-brand-secondary/30" : "text-tertiary ring-1 ring-secondary",
                    !ok && "opacity-50",
                  )}
                >
                  {e.label}
                  {!ok && <span className="text-xs font-normal">· {e.id === "jev" ? "sem chave" : "fora do ar"}</span>}
                </button>
              );
            })}
          </div>
        </Field>
        <div className="ml-auto flex items-center gap-3">
          {running && (
            <span className="text-sm text-tertiary tabular-nums">{warming ? "aquecendo os modelos locais…" : `${totalDone} decisões`}</span>
          )}
          {running ? (
            <button onClick={stop} className={btn("secondary")}>
              <StopCircle className="size-4" /> Parar
            </button>
          ) : (
            <button onClick={start} disabled={!engines.length} className={btn("primary")}>
              <PlayCircle className="size-4" /> {laneIds.length ? "Correr de novo" : "Largar"}
            </button>
          )}
        </div>
      </section>

      <Legend />

      {/* ------------------------------------------------ Raias */}
      {laneIds.length ? (
        <div className="space-y-3">
          {laneIds.map((e) => (
            <LaneView
              key={e}
              engine={e}
              lane={lanes[e]!}
              items={items}
              now={now}
              place={order.indexOf(e)}
              onOpen={setOpen}
            />
          ))}
        </div>
      ) : (
        <section className="surface grid place-items-center rounded-2xl px-6 py-14 text-center">
          <Flag01 className="size-8 text-fg-quaternary" />
          <p className="mt-3 text-md font-semibold text-primary">Escolha os motores e largue</p>
          <p className="mt-1 max-w-md text-sm text-tertiary">
            Cada motor recebe as mesmas mensagens de alunos e responde 4 perguntas sobre cada uma. Os quadradinhos enchem conforme as
            decisões chegam.
          </p>
        </section>
      )}

      {laneIds.length > 0 && totalDone > 0 && <Scoreboard lanes={lanes} items={items} now={now} />}

      <ItemDrawer
        item={open}
        engines={laneIds}
        cells={open ? Object.fromEntries(laneIds.map((e) => [e, lanes[e]!.cells[open.id]])) : {}}
        onClose={() => setOpen(null)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ Raia */

const QIDS = Object.keys(TRIAGE_QUESTIONS);

function LaneView({
  engine,
  lane,
  items,
  now,
  place,
  onOpen,
}: {
  engine: DecisionEngineId;
  lane: Lane;
  items: DecisionItem[];
  now: number;
  place: number;
  onOpen: (i: DecisionItem) => void;
}) {
  const e = engineInfo(engine);
  const st = laneStats(items, lane.cells);
  const elapsed = lane.startedAt ? (lane.finishedAt ?? now) - lane.startedAt : 0;
  const rate = elapsed > 0 ? st.done / (elapsed / 1000) : null;
  const progress = st.total ? st.done / st.total : 0;
  const finished = lane.finishedAt != null;

  return (
    <section className="surface overflow-hidden rounded-2xl">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 pt-3.5 pb-2.5">
        <div className="flex min-w-40 items-center gap-2.5">
          <EngineMark id={engine} className="size-8 text-sm" />
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold text-primary">
              {e.label}
              {finished && place >= 0 && (
                <span className="dec-pop rounded-full bg-brand-primary_alt px-2 py-0.5 text-[11px] font-semibold text-brand-secondary">
                  {place + 1}º · {fmtMs(elapsed)}
                </span>
              )}
            </p>
            <p className="text-xs text-quaternary">
              {e.kind} · {e.where}
            </p>
          </div>
        </div>
        <dl className="flex flex-1 flex-wrap justify-end gap-x-5 gap-y-1 text-right">
          <Stat label="feitas" value={`${st.done}/${st.total}`} />
          <Stat label="tempo" value={lane.startedAt ? fmtMs(elapsed) : "—"} mono />
          <Stat label="decisões/s" value={rate != null && st.done ? rate.toFixed(rate < 1 ? 2 : 1).replace(".", ",") : "—"} strong />
          <Stat label="p50 por decisão" value={fmtMs(st.p50)} />
          <Stat label="acerto" value={fmtPct(ratio(st.correct, st.answered))} strong />
          <Stat label="iria p/ revisão" value={fmtPct(ratio(st.review, st.answered))} />
        </dl>
      </header>
      <div className="h-1 bg-secondary_alt">
        <div className="dec-progress h-full bg-brand-solid" style={{ width: `${progress * 100}%` }} />
      </div>
      <ol className="flex flex-wrap gap-1.5 px-4 py-3.5" aria-label={`Mensagens decididas por ${e.label}`}>
        {items.map((it) => (
          <li key={it.id}>
            <Tile item={it} cell={lane.cells[it.id]} onOpen={() => onOpen(it)} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function Tile({ item, cell, onOpen }: { item: DecisionItem; cell?: CellState; onOpen: () => void }) {
  const run = cell?.run;
  const done = cell?.status === "done";
  const review = run?.ok && Object.values(run.answers).some((a) => a.route === "review");
  const right = run?.ok ? QIDS.filter((q) => run.answers[q]?.pick === item.gold[q]).length : 0;
  const label = !cell
    ? "não incluída"
    : cell.status === "skipped"
      ? "não rodou (limite do LLM)"
      : cell.status === "pending"
        ? "na fila"
        : cell.status === "running"
          ? "decidindo"
          : run?.ok
            ? `${right} de 4 certas${review ? ", iria para revisão" : ""} · ${fmtMs(run.ms)}`
            : `erro: ${run?.error ?? ""}`;
  return (
    <button
      onClick={onOpen}
      disabled={!cell || cell.status === "skipped"}
      title={`${item.texto}\n\n${label}`}
      aria-label={`Mensagem ${item.id}: ${label}`}
      className={cx(
        "grid size-8 grid-cols-2 gap-[2px] rounded-md p-[3px] outline-brand transition-transform focus-visible:outline-2 enabled:hover:scale-110",
        done && "dec-pop",
        cell?.status === "running" ? "dec-running bg-brand-primary_alt" : "bg-secondary_alt",
        review && "ring-2 ring-fg-warning-primary",
        cell?.status === "skipped" && "dec-skip opacity-40",
        done && !run?.ok && "bg-error-primary",
      )}
    >
      {QIDS.map((q) => {
        const a = run?.ok ? run.answers[q] : undefined;
        return (
          <span
            key={q}
            className={cx(
              "rounded-[3px]",
              !a ? "bg-transparent" : a.pick === item.gold[q] ? "bg-success-solid" : "dec-hatch bg-error-solid",
            )}
          />
        );
      })}
    </button>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-xs text-tertiary">
      <span className="flex items-center gap-2">
        <span className="grid size-6 grid-cols-2 gap-[2px] rounded bg-secondary_alt p-[2px] text-[0px]">
          {QIDS.map((q) => (
            <span key={q} className="rounded-[2px] bg-fg-quaternary/50" />
          ))}
        </span>
        1 mensagem · as 4 partes: {QIDS.map((q) => TRIAGE_LABELS[q].toLowerCase()).join(", ")}
      </span>
      <LegendSwatch className="bg-success-solid" label="acertou" />
      <LegendSwatch className="dec-hatch bg-error-solid" label="errou (hachurado)" />
      <span className="flex items-center gap-1.5">
        <span className="size-3.5 rounded ring-2 ring-fg-warning-primary" /> iria para revisão
      </span>
      <span className="flex items-center gap-1.5">
        <span className="dec-running size-3.5 rounded bg-brand-primary_alt" /> decidindo
      </span>
    </div>
  );
}

function LegendSwatch({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cx("size-3.5 rounded-[3px]", className)} /> {label}
    </span>
  );
}

/* ------------------------------------------------------------------ Placar */

function Scoreboard({ lanes, items, now }: { lanes: Partial<Record<DecisionEngineId, Lane>>; items: DecisionItem[]; now: number }) {
  const rows = (Object.keys(lanes) as DecisionEngineId[]).map((e) => {
    const lane = lanes[e]!;
    const st = laneStats(items, lane.cells);
    const elapsed = lane.startedAt ? (lane.finishedAt ?? now) - lane.startedAt : 0;
    return { e, st, rate: elapsed > 0 && st.done ? st.done / (elapsed / 1000) : null };
  });
  const withP50 = rows.filter((r) => r.st.p50 != null);
  const maxP50 = Math.max(1, ...withP50.map((r) => r.st.p50!));
  const fastest = withP50.length ? withP50.reduce((a, b) => (b.st.p50! < a.st.p50! ? b : a)) : null;
  const slowest = withP50.length ? withP50.reduce((a, b) => (b.st.p50! > a.st.p50! ? b : a)) : null;
  const times = fastest && slowest && fastest !== slowest ? slowest.st.p50! / fastest.st.p50! : null;

  return (
    <section className="surface space-y-5 rounded-2xl px-5 py-4">
      <div>
        <h2 className="text-md font-semibold text-primary">Tempo por decisão (p50)</h2>
        {times && times >= 1.5 && (
          <p className="mt-0.5 text-sm text-tertiary">
            <strong className="font-semibold text-primary">{engineInfo(fastest!.e).label}</strong> decidiu{" "}
            <strong className="font-semibold text-primary">{Math.round(times)}× mais rápido</strong> que{" "}
            {engineInfo(slowest!.e).label}.
          </p>
        )}
        <ul className="mt-3 space-y-2">
          {withP50.map((r) => (
            <li key={r.e} className="grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-3 text-sm">
              <span className="truncate font-medium text-secondary">{engineInfo(r.e).label}</span>
              <span className="h-3 rounded-full bg-secondary_alt">
                <span
                  className="dec-bar block h-full rounded-full bg-brand-solid"
                  style={{ width: `${Math.max((r.st.p50! / maxP50) * 100, 0.8)}%` }}
                />
              </span>
              <span className="text-right font-mono text-secondary tabular-nums">{fmtMs(r.st.p50)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[46rem] text-sm tabular-nums">
          <thead>
            <tr className="text-left text-xs text-quaternary">
              <th className="py-2 pr-3 font-medium">Motor</th>
              <th className="px-3 py-2 text-right font-medium">Acerto</th>
              {QIDS.map((q) => (
                <th key={q} className="px-3 py-2 text-right font-medium">
                  {TRIAGE_LABELS[q]}
                </th>
              ))}
              <th className="px-3 py-2 text-right font-medium" title="Erro quadrático das probabilidades: menor é melhor (0 = certo e confiante)">
                Brier
              </th>
              <th className="px-3 py-2 text-right font-medium">p95</th>
              <th className="px-3 py-2 text-right font-medium">Decisões/s</th>
              <th className="px-3 py-2 text-right font-medium">Revisão</th>
              <th className="px-3 py-2 text-right font-medium" title="Acerto só no que ele decidiria sozinho (confiança ≥ 60%)">
                Acerto no auto
              </th>
              <th className="py-2 pl-3 text-right font-medium">Tokens gerados</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ e, st, rate }) => (
              <tr key={e} className="border-t border-secondary/70">
                <td className="py-2.5 pr-3">
                  <span className="flex items-center gap-2 font-medium whitespace-nowrap text-primary">
                    <EngineMark id={e} className="size-6 text-[11px]" />
                    {engineInfo(e).label}
                    <span className="text-xs font-normal text-quaternary">n={st.done}</span>
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right font-semibold text-primary">{fmtPct(ratio(st.correct, st.answered))}</td>
                {QIDS.map((q) => (
                  <td key={q} className="px-3 py-2.5 text-right text-secondary">
                    {fmtPct(ratio(st.perQuestion[q].correct, st.perQuestion[q].total))}
                  </td>
                ))}
                <td className="px-3 py-2.5 text-right text-secondary">{st.brier == null ? "—" : st.brier.toFixed(2).replace(".", ",")}</td>
                <td className="px-3 py-2.5 text-right text-secondary">{fmtMs(st.p95)}</td>
                <td className="px-3 py-2.5 text-right text-secondary">{rate == null ? "—" : rate.toFixed(rate < 1 ? 2 : 1).replace(".", ",")}</td>
                <td className="px-3 py-2.5 text-right text-secondary">{fmtPct(ratio(st.review, st.answered))}</td>
                <td className="px-3 py-2.5 text-right text-secondary">{fmtPct(ratio(st.autoCorrect, st.autoTotal))}</td>
                <td className="py-2.5 pl-3 text-right text-secondary" title={engineInfo(e).kind === "LLM" ? undefined : "Modelo de decisão não gera texto: lê a mensagem uma vez e devolve as probabilidades"}>
                  {engineInfo(e).kind === "LLM" ? st.tokensOut.toLocaleString("pt-BR") : "0 · não gera"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-quaternary">
          Acerto por pergunta respondida. As mensagens ambíguas contam igual. Clique num quadradinho para ver as probabilidades de cada motor.
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Pequenos */

function Stat({ label, value, strong, mono }: { label: string; value: string; strong?: boolean; mono?: boolean }) {
  return (
    <div>
      <dt className="text-[11px] text-quaternary">{label}</dt>
      <dd className={cx("text-sm tabular-nums", strong ? "font-semibold text-primary" : "text-secondary", mono && "font-mono")}>{value}</dd>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-tertiary">
        {label}
        {hint && <span className="font-normal text-quaternary"> · {hint}</span>}
      </p>
      {children}
    </div>
  );
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  disabled,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg bg-secondary_alt p-0.5 ring-1 ring-secondary">
      {options.map((o) => (
        <button
          key={String(o.value)}
          aria-pressed={o.value === value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={cx(
            "rounded-md px-3 py-1 text-sm font-medium outline-brand transition-colors focus-visible:outline-2 disabled:cursor-not-allowed",
            o.value === value ? "bg-primary text-primary shadow-xs" : "text-tertiary hover:text-secondary",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const btn = (kind: "primary" | "secondary") =>
  cx(
    "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold outline-brand transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50",
    kind === "primary" ? "bg-brand-solid text-white hover:bg-brand-solid_hover" : "bg-primary text-secondary ring-1 ring-primary hover:bg-primary_hover",
  );
