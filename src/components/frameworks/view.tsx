"use client";

import { CheckCircle, PlayCircle, StopCircle, XCircle } from "@untitledui/icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { btn, Segmented } from "@/components/decisions/race";
import { fmtInt, fmtMs, fmtUsd } from "@/components/observability/fmt";
import {
  BENCH_MODELS, DEFAULT_BENCH_MODEL, DX, FRAMEWORK_INFO, LEVEL_METRICS, LEVEL_RUN, LEVELS, MAX_OUTPUT_TOKENS, PLAN, PROVIDER_LABEL, type LevelMetric,
} from "@/core/bench/catalog";
import { FRAMEWORKS, type BenchRun, type Framework } from "@/core/bench/types";
import { cx } from "@/utils/cx";
import { Demo } from "./demo";
import { Playground, type Examples } from "./playground";
import { StressPanel } from "./stress";

/*
 * Bancada de frameworks: o mesmo nível rodando em AI SDK, Mastra e LangChain, medido igual.
 * A tela só organiza: quem mede é /api/bench/run (um caso por chamada).
 */

type Case = { id: string; label: string };
type Meta = {
  cases: Record<string, Case[]>;
  sources: { framework: Framework; level: number; file: string; code: string; loc: number }[];
  versions: Record<string, string>;
  langfuse: boolean;
  examples?: Examples;
};
type Results = Record<Framework, BenchRun[]>;
type Meter = { status: "ok" | "rate-limited"; percent: number; resetsAt: string };
type GoUsage = { rolling: Meter; weekly: Meter; monthly: Meter } | null;

const RESULTS_KEY = "ai-lab:bench-results";

const empty = (): Results => ({ "ai-sdk": [], mastra: [], langchain: [] });

export function FrameworksView() {
  const [meta, setMeta] = useState<Meta>();
  const [level, setLevel] = useState(1);
  // Demonstração (usar o nível como no dia a dia) é o padrão; o benchmark mede os três com os casos fixos.
  const [mode, setMode] = useState<"demo" | "bench">("demo");
  const [model, setModel] = useState<string>(DEFAULT_BENCH_MODEL);
  const [reps, setReps] = useState(3);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [results, setResults] = useState<Record<number, Results>>({});

  // Resultados ficam no navegador: recarregar a página não apaga o que já rodou (só desta máquina).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(RESULTS_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- leitura única do armazenamento local
      if (saved) setResults(JSON.parse(saved) as Record<number, Results>);
    } catch {}
  }, []);
  const [live, setLive] = useState<Record<Framework, string>>({ "ai-sdk": "", mastra: "", langchain: "" });
  const [liveCase, setLiveCase] = useState<Partial<Record<Framework, string>>>({});
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [goUsage, setGoUsage] = useState<GoUsage>(null);
  const stop = useRef<AbortController | null>(null);

  useEffect(() => {
    if (progress) return; // grava no fim da rodada, não a cada execução
    try {
      if (Object.keys(results).length) localStorage.setItem(RESULTS_KEY, JSON.stringify(results));
    } catch {
      /* cota cheia: fica só na aba */
    }
  }, [results, progress]);

  const loadGoUsage = () =>
    fetch("/api/bench/usage")
      .then((r) => r.json())
      .then((j: { go: GoUsage }) => setGoUsage(j.go))
      .catch(() => {});

  useEffect(() => {
    fetch("/api/bench/meta")
      .then((r) => r.json())
      .then(setMeta)
      .catch(() => {});
    loadGoUsage();
  }, []);

  const lv = LEVELS.find((l) => l.n === level)!;
  const runMode = LEVEL_RUN[level] ?? { kind: "reps" as const };
  const count = runMode.kind === "count" ? (counts[level] ?? runMode.options[0]) : 0;
  const repsHere = runMode.kind === "count" ? 1 : reps;
  const cases = useMemo(() => {
    const all = meta?.cases[String(level)] ?? [];
    return count ? all.slice(0, count) : all;
  }, [meta, level, count]);
  const jobsPerFw = cases.length * repsHere;

  async function run() {
    const ctrl = new AbortController();
    stop.current = ctrl;
    setResults((r) => ({ ...r, [level]: empty() }));
    const jobs: { fw: Framework; caseId: string }[] = [];
    for (let rep = 0; rep < repsHere; rep++)
      for (const c of cases) for (const fw of FRAMEWORKS) jobs.push({ fw, caseId: c.id });
    setProgress({ done: 0, total: jobs.length });
    const push = (run: BenchRun) => {
      setResults((all) => {
        const cur = all[level] ?? empty();
        return { ...all, [level]: { ...cur, [run.framework]: [...cur[run.framework], run] } };
      });
      setProgress((p) => p && { ...p, done: p.done + 1 });
    };

    // Uma fila por framework, rodando ao mesmo tempo: os três disputam a rede igual.
    await Promise.all(
      FRAMEWORKS.map(async (fw) => {
        for (const job of jobs.filter((j) => j.fw === fw)) {
          if (ctrl.signal.aborted) return;
          try {
            const res = await fetch("/api/bench/run", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ framework: fw, level, caseId: job.caseId, model }),
              signal: ctrl.signal,
            });
            if (level === 1) {
              setLive((l) => ({ ...l, [fw]: "" }));
              setLiveCase((c) => ({ ...c, [fw]: job.caseId }));
              const reader = res.body!.getReader();
              const dec = new TextDecoder();
              let buf = "";
              for (;;) {
                const { value, done } = await reader.read();
                if (done) break;
                buf += dec.decode(value, { stream: true });
                const lines = buf.split("\n");
                buf = lines.pop() ?? "";
                for (const line of lines) {
                  if (!line.trim()) continue;
                  const ev = JSON.parse(line) as { type: "delta"; text: string } | { type: "done"; run: BenchRun };
                  if (ev.type === "delta") setLive((l) => ({ ...l, [fw]: l[fw] + ev.text }));
                  else {
                    push(ev.run);
                    setLiveCase((c) => ({ ...c, [fw]: undefined }));
                  }
                }
              }
            } else push((await res.json()) as BenchRun);
          } catch {
            if (ctrl.signal.aborted) return;
          }
        }
      }),
    );
    setProgress(null);
    stop.current = null;
    if (model.startsWith("opencode-go/")) loadGoUsage();
  }

  const res = results[level] ?? empty();
  const running = progress !== null;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 pt-[calc(var(--header-h)+1rem)] pb-16">
        <div className="max-w-3xl pt-2">
          <h1 className="text-display-xs font-semibold tracking-tight text-primary">Frameworks</h1>
          <p className="mt-1 text-md text-tertiary">
            O mesmo problema resolvido com o <b className="text-secondary">AI SDK</b> (linha de base), o <b className="text-secondary">Mastra</b> e o{" "}
            <b className="text-secondary">LangChain</b>, em 10 níveis do chat ao stress de produção. Mesmo modelo, temperatura 0, mesmos
            prompts e mesmas tools; o custo é tokens × preço público, igual para os três.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
          <span className="text-quaternary">Versões exatas:</span>
          {Object.entries(meta?.versions ?? {}).map(([p, v]) => (
            <code key={p} className="rounded-md bg-secondary_alt px-1.5 py-0.5 font-mono text-tertiary ring-1 ring-secondary">
              {p}@{v}
            </code>
          ))}
        </div>

        <nav aria-label="Níveis" className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {LEVELS.map((l) => (
            <button
              key={l.n}
              onClick={() => setLevel(l.n)}
              disabled={running}
              aria-current={l.n === level ? "step" : undefined}
              className={cx(
                "rounded-xl px-3 py-2 text-left outline-brand ring-1 transition-colors focus-visible:outline-2 disabled:cursor-not-allowed",
                l.n === level ? "bg-brand-primary_alt ring-brand" : "surface ring-secondary hover:bg-primary_hover",
              )}
            >
              <span className="flex items-center justify-between text-xs text-quaternary">
                Nível {l.n}
                {!l.ready && <span className="rounded-full bg-secondary_alt px-1.5 text-[10px]">em breve</span>}
              </span>
              <span className={cx("block truncate text-sm font-semibold", l.ready ? "text-primary" : "text-tertiary")}>{l.title}</span>
            </button>
          ))}
        </nav>

        <section className="surface rounded-2xl px-5 py-4">
          <h2 className="text-md font-semibold text-primary">
            {lv.n}. {lv.title}
          </h2>
          <p className="mt-0.5 text-sm text-secondary">{lv.goal}</p>
          <p className="mt-0.5 text-sm text-tertiary">
            <span className="font-semibold text-secondary">Testa: </span>
            {lv.tests}
          </p>

          {level !== 10 && lv.ready && (
            <div className="mt-4">
              <Segmented
                label="Modo"
                disabled={running}
                options={[
                  { value: "demo", label: "Demonstração: usar como no dia a dia" },
                  { value: "bench", label: "Benchmark: comparar os 3 nos casos fixos" },
                ]}
                value={mode}
                onChange={setMode}
              />
            </div>
          )}

          {level === 10 || mode === "demo" ? null : lv.ready ? (
            <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-tertiary">Modelo (o mesmo nos três)</span>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  disabled={running}
                  className="rounded-lg bg-primary px-3 py-2 text-sm text-primary ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2"
                >
                  {(Object.keys(PROVIDER_LABEL) as (keyof typeof PROVIDER_LABEL)[]).map((p) => (
                    <optgroup key={p} label={PROVIDER_LABEL[p]}>
                      {BENCH_MODELS.filter((m) => m.provider === p && p !== "mock").map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label} · {m.note}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {model.startsWith("opencode-go/") && <GoMeter usage={goUsage} />}
              </label>
              {runMode.kind === "count" ? (
                <div>
                  <span className="mb-1.5 block text-xs font-medium text-tertiary">Casos (cada um roda 1× por framework)</span>
                  <Segmented
                    label="Casos"
                    disabled={running}
                    options={runMode.options.map((n) => ({ value: n, label: String(n) }))}
                    value={count}
                    onChange={(n) => setCounts((c) => ({ ...c, [level]: n }))}
                  />
                </div>
              ) : (
                <div>
                  <span className="mb-1.5 block text-xs font-medium text-tertiary">Vezes por caso</span>
                  <Segmented label="Vezes por caso" disabled={running} options={[{ value: 1, label: "1" }, { value: 3, label: "3" }, { value: 5, label: "5" }]} value={reps} onChange={setReps} />
                </div>
              )}
              <p className="text-xs text-quaternary">
                {cases.length} {cases.length === 1 ? "caso" : "casos"} · {jobsPerFw} execuções por framework · temperatura 0 · até {fmtInt(MAX_OUTPUT_TOKENS)} tokens de saída
              </p>
              <div className="ml-auto flex items-center gap-2">
                {running && (
                  <span className="text-xs text-tertiary tabular-nums">
                    {progress.done}/{progress.total}
                  </span>
                )}
                {running ? (
                  <button onClick={() => stop.current?.abort()} className={btn("secondary")}>
                    <StopCircle className="size-4" /> Parar
                  </button>
                ) : (
                  <button onClick={run} disabled={!cases.length} className={btn("primary")}>
                    <PlayCircle className="size-4" /> Rodar nos 3
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-4 grid gap-2.5 md:grid-cols-3">
              {FRAMEWORKS.map((fw) => (
                <div key={fw} className="surface-inset rounded-xl px-4 py-3">
                  <p className="text-sm font-semibold text-primary">{FRAMEWORK_INFO[fw].label}</p>
                  <p className="mt-1 text-sm text-tertiary">{PLAN[level]?.[fw]}</p>
                </div>
              ))}
              <p className="text-xs text-quaternary md:col-span-3">Ainda não implementado: este é o plano de como cada framework vai resolver o nível.</p>
            </div>
          )}
        </section>

        {level === 10 && <StressPanel langfuse={!!meta?.langfuse} />}

        {level !== 10 && mode === "demo" && <Playground level={level} cases={meta?.cases[String(level)] ?? []} examples={meta?.examples} />}

        {lv.ready && level !== 10 && mode === "bench" && (
          <>
            <Summary level={level} res={res} loc={meta?.sources} />
            <div className="grid gap-4 lg:grid-cols-3">
              {FRAMEWORKS.map((fw) => (
                <Column
                  key={fw}
                  fw={fw}
                  level={level}
                  runs={res[fw]}
                  live={level === 1 && liveCase[fw] !== undefined ? { caseId: liveCase[fw]!, text: live[fw] } : undefined}
                  source={meta?.sources.find((s) => s.framework === fw && s.level === level)}
                  cases={meta?.cases[String(level)] ?? []}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ resumo */

const pct = (xs: number[], p: number) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function Summary({ level, res, loc }: { level: number; res: Results; loc?: Meta["sources"] }) {
  const rows = FRAMEWORKS.map((fw) => {
    const runs = res[fw];
    const ms = runs.map((r) => r.ms);
    const costs = runs.map((r) => r.costUsd ?? 0);
    return {
      fw,
      n: runs.length,
      ok: runs.filter((r) => r.ok).length,
      p50: pct(ms, 50),
      p95: pct(ms, 95),
      ttft: pct(runs.flatMap((r) => (r.ttftMs != null ? [r.ttftMs] : [])), 50),
      tokIn: avg(runs.map((r) => r.usage.input)),
      tokOut: avg(runs.map((r) => r.usage.output)),
      cost: avg(costs),
      total: costs.reduce((a, b) => a + b, 0),
      extras: Object.fromEntries((LEVEL_METRICS[level] ?? []).map((m) => [m.key, avg(runs.flatMap((r) => (r.extra?.[m.key] != null ? [r.extra[m.key]] : [])))])),
      loc: loc?.find((s) => s.framework === fw && s.level === level)?.loc,
      dx: DX[level]?.[fw]?.score,
    };
  });
  const best = (k: "rate" | "p50" | "p95" | "cost" | "loc") => {
    const vals = rows.map((r) => (k === "rate" ? (r.n ? r.ok / r.n : null) : k === "loc" ? (r.loc ?? null) : r[k]));
    const ok = vals.filter((v): v is number => v != null);
    if (ok.length < 2) return null;
    return k === "rate" ? Math.max(...ok) : Math.min(...ok);
  };
  const isBest = (k: Parameters<typeof best>[0], v: number | null | undefined) => v != null && best(k) === v;
  const metrics = LEVEL_METRICS[level] ?? [];
  const bestExtra = (m: LevelMetric) => {
    const vals = rows.map((r) => r.extras[m.key]).filter((v): v is number => v != null);
    if (!m.better || vals.length < 2) return null;
    return m.better === "high" ? Math.max(...vals) : Math.min(...vals);
  };
  const cell = "px-3 py-2 text-right tabular-nums";

  return (
    <section className="surface overflow-hidden rounded-2xl">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="text-xs text-quaternary">
              <th className="px-5 py-2.5 text-left font-medium">Framework</th>
              <th className={cell + " font-medium"}>Acerto</th>
              <th className={cell + " font-medium"}>p50</th>
              <th className={cell + " font-medium"}>p95</th>
              {level === 1 && <th className={cell + " font-medium"}>1º token (p50)</th>}
              <th className={cell + " font-medium"}>Tokens (entrada / saída)</th>
              <th className={cell + " font-medium"}>Custo médio</th>
              <th className={cell + " font-medium"}>Custo total</th>
              {metrics.map((m) => (
                <th key={m.key} className={cell + " font-medium"}>
                  {m.label}
                </th>
              ))}
              <th className={cell + " font-medium"}>Linhas de lógica</th>
              <th className="px-5 py-2 text-right font-medium">DX</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.fw} className="border-t border-secondary">
                <td className="px-5 py-2.5">
                  <span className="font-semibold text-primary">{FRAMEWORK_INFO[r.fw].label}</span>
                  <span className="ml-2 text-xs text-quaternary">{FRAMEWORK_INFO[r.fw].role}</span>
                </td>
                <td className={cx(cell, isBest("rate", r.n ? r.ok / r.n : null) ? "font-semibold text-success-primary" : "text-secondary")}>
                  {r.n ? `${r.ok}/${r.n} · ${Math.round((r.ok / r.n) * 100)}%` : "—"}
                </td>
                <td className={cx(cell, isBest("p50", r.p50) ? "font-semibold text-success-primary" : "text-secondary")}>{fmtMs(r.p50)}</td>
                <td className={cx(cell, isBest("p95", r.p95) ? "font-semibold text-success-primary" : "text-secondary")}>{fmtMs(r.p95)}</td>
                {level === 1 && <td className={cx(cell, "text-secondary")}>{fmtMs(r.ttft)}</td>}
                <td className={cx(cell, "text-secondary")}>{r.tokIn == null ? "—" : `${fmtInt(Math.round(r.tokIn))} / ${fmtInt(Math.round(r.tokOut ?? 0))}`}</td>
                <td className={cx(cell, isBest("cost", r.cost) ? "font-semibold text-success-primary" : "text-secondary")}>{r.n ? fmtUsd(r.cost) : "—"}</td>
                <td className={cx(cell, "text-secondary")}>{r.n ? fmtUsd(r.total) : "—"}</td>
                {metrics.map((m) => {
                  const v = r.extras[m.key];
                  return (
                    <td key={m.key} className={cx(cell, v != null && bestExtra(m) === v ? "font-semibold text-success-primary" : "text-secondary")}>
                      {fmtMetric(m, v)}
                    </td>
                  );
                })}
                <td className={cx(cell, isBest("loc", r.loc) ? "font-semibold text-success-primary" : "text-secondary")}>{r.loc ?? "—"}</td>
                <td className="px-5 py-2 text-right text-secondary tabular-nums">{r.dx ? `${r.dx}/5` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-secondary px-5 py-2.5 text-xs text-quaternary">
        Em verde, o melhor de cada coluna. p50/p95 = tempo total de cada execução. Linhas de lógica = arquivo do nível sem imports, comentários e
        linhas vazias. LLM varia: rode pelo menos 20 execuções por caso antes de tirar conclusão.
      </p>
    </section>
  );
}

function fmtMetric(m: LevelMetric, v: number | null | undefined) {
  if (v == null) return "—";
  if (m.fmt === "ms") return fmtMs(v);
  if (m.fmt === "pct") return `${Math.round(v * 100)}%`;
  return Number.isInteger(v) ? fmtInt(v) : v.toFixed(1).replace(".", ",");
}

/* ------------------------------------------------------------------ coluna de cada framework */

function Column({
  fw,
  level,
  runs,
  live,
  source,
  cases,
}: {
  fw: Framework;
  level: number;
  runs: BenchRun[];
  live?: { caseId: string; text: string };
  source?: Meta["sources"][number];
  cases: Case[];
}) {
  const dx = DX[level]?.[fw];
  const label = (id: string) => cases.find((c) => c.id === id)?.label ?? id;
  // Execução mostrada na demonstração: a escolhida na lista ou, sem escolha, a última.
  const [picked, setPicked] = useState<number | null>(null);
  const shown = picked != null && runs[picked] ? picked : runs.length - 1;
  const run = runs[shown];
  return (
    <section className="surface flex min-w-0 flex-col gap-3 rounded-2xl px-4 py-4">
      <header>
        <p className="text-md font-semibold text-primary">{FRAMEWORK_INFO[fw].label}</p>
        <p className="text-xs text-quaternary">{source?.file ?? FRAMEWORK_INFO[fw].dir}</p>
      </header>

      {dx && (
        <p className="surface-inset rounded-xl px-3 py-2 text-sm text-tertiary">
          <span className="font-semibold text-secondary">DX {dx.score}/5: </span>
          {dx.note}
        </p>
      )}

      {source && (
        <details className="surface-inset rounded-xl">
          <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-secondary">Ver o código ({source.loc} linhas de lógica)</summary>
          <pre className="max-h-96 overflow-auto border-t border-secondary px-3 py-2 font-mono text-[11px] leading-relaxed text-secondary">{source.code}</pre>
        </details>
      )}

      {(live || run?.detail) && (
        <section className="rounded-xl bg-secondary_alt/40 px-3 py-3 ring-1 ring-secondary">
          <p className="mb-2 flex items-center justify-between gap-2 text-xs text-quaternary">
            <span className="font-semibold tracking-wide uppercase">Demonstração</span>
            {!live && runs.length > 1 && <span>execução {shown + 1} de {runs.length} · clique na lista para ver outra</span>}
          </p>
          {live ? (
            <Demo detail={{ kind: "chat", prompt: label(live.caseId), answer: "" }} fw={fw} live={live.text} />
          ) : (
            run?.detail && <Demo key={shown} detail={run.detail} fw={fw} ok={run.ok} why={run.error ?? run.why} />
          )}
        </section>
      )}

      <ol className="space-y-1.5">
        {runs.map((r, i) => (
          <li
            key={i}
            onClick={() => setPicked(i)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setPicked(i))}
            role="button"
            tabIndex={0}
            aria-pressed={i === shown}
            className={cx(
              "outline-brand focus-visible:outline-2",
              "cursor-pointer rounded-lg px-2 py-1.5 text-xs ring-1 transition-colors",
              i === shown ? "bg-brand-primary_alt/40 ring-brand" : "ring-secondary hover:bg-primary_hover",
            )}
          >
            <p className="flex items-center gap-1.5">
              {r.ok ? <CheckCircle className="size-3.5 shrink-0 text-success-primary" /> : <XCircle className="size-3.5 shrink-0 text-error-primary" />}
              <span className="min-w-0 flex-1 truncate text-secondary" title={label(r.caseId)}>
                {label(r.caseId)}
              </span>
              <span className="shrink-0 text-quaternary tabular-nums">
                {fmtMs(r.ms)}
                {r.ttftMs != null && ` · 1º ${fmtMs(r.ttftMs)}`} · {fmtInt(r.usage.input + r.usage.output)} tok
              </span>
            </p>
            {!r.ok && (r.why || r.error) && <p className="mt-0.5 pl-5 text-error-primary">{r.error ?? r.why}</p>}
            {r.trace && (
              <p className="mt-0.5 truncate pl-5 text-quaternary" title={r.trace}>
                {r.trace}
              </p>
            )}
            {level !== 1 && r.output && (
              <p className="mt-0.5 line-clamp-2 pl-5 text-tertiary" title={r.output}>
                {r.output}
              </p>
            )}
          </li>
        ))}
        {!runs.length && <li className="text-xs text-quaternary">Ainda não rodou.</li>}
      </ol>
    </section>
  );
}

/** Consumo da assinatura do OpenCode Go: as três cotas que ele controla. */
function GoMeter({ usage }: { usage: GoUsage }) {
  if (!usage) return <span className="mt-1.5 block text-xs text-quaternary">OpenCode Go: consumo indisponível (confira OPENCODE_API_KEY).</span>;
  const items = [
    ["5 h", usage.rolling],
    ["semana", usage.weekly],
    ["mês", usage.monthly],
  ] as const;
  return (
    <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-tertiary">
      <span className="text-quaternary">Assinatura Go usada:</span>
      {items.map(([label, m]) => (
        <span key={label} className="inline-flex items-center gap-1.5" title={`renova ${new Date(m.resetsAt).toLocaleString("pt-BR")}`}>
          {label}
          <span className="h-1.5 w-12 overflow-hidden rounded-full bg-quaternary" aria-hidden>
            <span className={cx("block h-full rounded-full", m.status === "ok" ? "bg-brand-solid" : "bg-error-solid")} style={{ width: `${m.percent}%` }} />
          </span>
          <span className={cx("tabular-nums", m.status !== "ok" && "text-error-primary")}>{m.percent}%</span>
        </span>
      ))}
    </span>
  );
}
