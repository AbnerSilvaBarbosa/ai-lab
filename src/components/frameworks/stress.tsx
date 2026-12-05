"use client";

import { PlayCircle, StopCircle } from "@untitledui/icons";
import { useRef, useState } from "react";
import { btn, Segmented } from "@/components/decisions/race";
import { fmtInt, fmtMs } from "@/components/observability/fmt";
import { BENCH_MODELS, FRAMEWORK_INFO, PROVIDER_LABEL, STRESS_FAIL_RATES, STRESS_TOTALS } from "@/core/bench/catalog";
import { FRAMEWORKS, type Framework } from "@/core/bench/types";
import { cx } from "@/utils/cx";

/*
 * Nível 10: teste de carga num framework de cada vez (a memória medida é só dele), mais o cold start
 * (importar o framework num processo Node novo). Quem mede é /api/bench/stress.
 */

type Summary = {
  framework: Framework;
  total: number;
  ok: number;
  p50: number;
  p95: number;
  wallMs: number;
  perSecond: number;
  heapMb: { before: number; peak: number; after: number };
  duplicates: number;
  avgTools: number;
  errors: Record<string, number>;
};
type Cold = { importMs: number; rssMb: number };

export function StressPanel({ langfuse }: { langfuse: boolean }) {
  const [model, setModel] = useState("mock/f10");
  const [total, setTotal] = useState<number>(100);
  const [toolFail, setToolFail] = useState<number>(0.1);
  const [trace, setTrace] = useState(false);
  const [res, setRes] = useState<Partial<Record<Framework, Summary | { error: string }>>>({});
  const [cold, setCold] = useState<Partial<Record<Framework, Cold>>>({});
  const [running, setRunning] = useState<Framework | null>(null);
  const stop = useRef<AbortController | null>(null);
  const real = !model.startsWith("mock/");
  // Com modelo de verdade a rota limita a 20 execuções e 5 simultâneas.
  const shownTotal = real ? Math.min(total, 20) : total;

  async function run() {
    const ctrl = new AbortController();
    stop.current = ctrl;
    setRes({});
    for (const fw of FRAMEWORKS) {
      if (ctrl.signal.aborted) break;
      setRunning(fw);
      try {
        const r = await fetch("/api/bench/stress", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ framework: fw, model, total, concurrency: total, toolFailRate: toolFail, trace }),
          signal: ctrl.signal,
        });
        const j = (await r.json()) as Summary | { error: string };
        setRes((s) => ({ ...s, [fw]: j }));
      } catch (e) {
        if (!ctrl.signal.aborted) setRes((s) => ({ ...s, [fw]: { error: String(e) } }));
      }
      if (!cold[fw]) {
        const c = (await fetch(`/api/bench/stress?framework=${fw}`).then((r) => r.json()).catch(() => null)) as Cold | null;
        if (c && "importMs" in c) setCold((s) => ({ ...s, [fw]: c }));
      }
    }
    setRunning(null);
    stop.current = null;
  }

  const cell = "px-3 py-2 text-right tabular-nums";
  return (
    <>
      <section className="surface rounded-2xl px-5 py-4">
        <p className="text-sm text-secondary">
          O agente do nível 3 com duas coisas de produção: a tool do banco falha numa fração das chamadas (o agente tem que repetir) e uma tool com
          efeito colateral (<code className="font-mono text-xs">registrarRelatorio</code>) tem que rodar <b>uma vez</b> por execução. O modelo{" "}
          <b>simulado</b> segue o roteiro com latência de 150 a 450 ms e devolve 500/429 numa fração dos pedidos: mede o framework, não o modelo, e não
          custa nada. Mesmos retries nos três (2).
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-tertiary">Modelo</span>
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              disabled={!!running}
              className="rounded-lg bg-primary px-3 py-2 text-sm text-primary ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2"
            >
              {(["mock", "free", "opencode-go", "openrouter"] as const).map((p) => (
                <optgroup key={p} label={PROVIDER_LABEL[p]}>
                  {BENCH_MODELS.filter((m) => m.provider === p).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} · {m.note}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div>
            <span className="mb-1.5 block text-xs font-medium text-tertiary">Execuções simultâneas</span>
            <Segmented label="Execuções" disabled={!!running} options={STRESS_TOTALS.map((n) => ({ value: n, label: String(n) }))} value={total} onChange={setTotal} />
          </div>
          <div>
            <span className="mb-1.5 block text-xs font-medium text-tertiary">Falha na tool do banco</span>
            <Segmented
              label="Falha na tool"
              disabled={!!running}
              options={STRESS_FAIL_RATES.map((n) => ({ value: n, label: `${Math.round(n * 100)}%` }))}
              value={toolFail}
              onChange={setToolFail}
            />
          </div>
          <label className={cx("flex items-center gap-2 text-sm", langfuse ? "text-secondary" : "text-quaternary")} title={langfuse ? "" : "Defina LANGFUSE_* no .env.local e suba langfuse/docker-compose.yml"}>
            <input type="checkbox" checked={trace} disabled={!langfuse || !!running} onChange={(e) => setTrace(e.target.checked)} className="size-4 accent-brand-solid" />
            Traces no Langfuse
          </label>
          <div className="ml-auto flex items-center gap-2">
            {running && <span className="text-xs text-tertiary">rodando {FRAMEWORK_INFO[running].label}…</span>}
            {running ? (
              <button onClick={() => stop.current?.abort()} className={btn("secondary")}>
                <StopCircle className="size-4" /> Parar
              </button>
            ) : (
              <button onClick={run} className={btn("primary")}>
                <PlayCircle className="size-4" /> Rodar nos 3
              </button>
            )}
          </div>
        </div>
        {real && <p className="mt-3 text-xs text-warning-primary">Modelo de verdade: limitado a {shownTotal} execuções, 5 ao mesmo tempo (limite dos provedores e termos do Go).</p>}
      </section>

      <section className="surface overflow-hidden rounded-2xl">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead>
              <tr className="text-xs text-quaternary">
                <th className="px-5 py-2.5 text-left font-medium">Framework</th>
                <th className={cell + " font-medium"}>Acerto</th>
                <th className={cell + " font-medium"}>p50</th>
                <th className={cell + " font-medium"}>p95</th>
                <th className={cell + " font-medium"}>Vazão</th>
                <th className={cell + " font-medium"}>Heap (antes → pico)</th>
                <th className={cell + " font-medium"}>Duplicatas</th>
                <th className={cell + " font-medium"}>Tools / execução</th>
                <th className={cell + " font-medium"}>Cold start (import · RSS)</th>
                <th className="px-5 py-2 text-left font-medium">Erros</th>
              </tr>
            </thead>
            <tbody>
              {FRAMEWORKS.map((fw) => {
                const r = res[fw];
                const c = cold[fw];
                const s = r && "ok" in r ? r : null;
                return (
                  <tr key={fw} className="border-t border-secondary align-top">
                    <td className="px-5 py-2.5 font-semibold text-primary">{FRAMEWORK_INFO[fw].label}</td>
                    <td className={cx(cell, s && s.ok === s.total ? "text-success-primary" : "text-secondary")}>{s ? `${s.ok}/${s.total}` : "—"}</td>
                    <td className={cx(cell, "text-secondary")}>{s ? fmtMs(s.p50) : "—"}</td>
                    <td className={cx(cell, "text-secondary")}>{s ? fmtMs(s.p95) : "—"}</td>
                    <td className={cx(cell, "text-secondary")}>{s ? `${String(s.perSecond).replace(".", ",")}/s` : "—"}</td>
                    <td className={cx(cell, "text-secondary")}>{s ? `${fmtInt(s.heapMb.before)} → ${fmtInt(s.heapMb.peak)} MB` : "—"}</td>
                    <td className={cx(cell, s?.duplicates ? "font-semibold text-error-primary" : "text-secondary")}>{s ? s.duplicates : "—"}</td>
                    <td className={cx(cell, "text-secondary")}>{s ? String(s.avgTools).replace(".", ",") : "—"}</td>
                    <td className={cx(cell, "text-secondary")}>{c ? `${fmtMs(c.importMs)} · ${c.rssMb} MB` : "—"}</td>
                    <td className="max-w-72 px-5 py-2 text-xs text-error-primary">
                      {r && "error" in r ? r.error : s && Object.keys(s.errors).length ? Object.entries(s.errors).map(([k, n]) => `${n}× ${k}`).join(" · ") : ""}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-secondary px-5 py-2.5 text-xs text-quaternary">
          Um framework por vez, no mesmo processo do Next.js: o heap é indicativo (o dev server e o hot reload também ocupam memória). Duplicata =
          relatório registrado mais de uma vez na mesma execução. Cold start = importar o framework num processo Node novo.
        </p>
      </section>
    </>
  );
}
