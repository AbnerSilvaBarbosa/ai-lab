"use client";

import { Dice3, RefreshCcw01, SearchLg } from "@untitledui/icons";
import { useEffect, useMemo, useState } from "react";
import { btn } from "@/components/decisions/race";
import { TOKEN_PROMPTS } from "@/core/sampling/catalog";
import { NEUTRAL, entropyBits, sample, shape, showToken, type Knobs, type TokenLogprob } from "@/core/sampling/math";
import { cx } from "@/utils/cx";

type Dist = { prompt: string; candidates: TokenLogprob[]; sampled: TokenLogprob | null; provider?: string; cost: number };

const pct = (p: number) => (p >= 0.995 ? "100%" : p < 0.001 ? (p > 0 ? "<0,1%" : "0%") : `${(p * 100).toFixed(1).replace(".", ",")}%`);
const num = (v: number, d = 2) => v.toFixed(d).replace(".", ",");

const QUICK: { label: string; knobs: Knobs }[] = [
  { label: "Neutro (T 1)", knobs: NEUTRAL },
  { label: "T 0", knobs: { ...NEUTRAL, temperature: 0 } },
  { label: "T 0,3", knobs: { ...NEUTRAL, temperature: 0.3 } },
  { label: "T 1,8", knobs: { ...NEUTRAL, temperature: 1.8 } },
  { label: "T 1,8 + min-p 0,1", knobs: { ...NEUTRAL, temperature: 1.8, minP: 0.1 } },
  { label: "T 1,8 + top-p 0,9", knobs: { ...NEUTRAL, temperature: 1.8, topP: 0.9 } },
];

/**
 * Laboratório do próximo token: UMA chamada traz os 20 candidatos do modelo; temperatura, top-k,
 * top-p e min-p são aplicados aqui no navegador, com a mesma conta do servidor de inferência.
 */
export function TokenLab() {
  const [prompt, setPrompt] = useState(TOKEN_PROMPTS[0]);
  const [dist, setDist] = useState<Dist | null>(null);
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [knobs, setKnobs] = useState<Knobs>(NEUTRAL);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [last, setLast] = useState<string>();

  async function load(text = prompt) {
    setLoading(true);
    setError(undefined);
    try {
      const r = await fetch("/api/sampling/distribution", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: text }),
      });
      const json = await r.json();
      if (!r.ok) throw new Error(json.error ?? r.statusText);
      setDist(json);
      setCounts({});
      setLast(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  // Abre já com um exemplo (custa ~US$ 0,000001). Timer cancelável: no StrictMode (dev) o React monta,
  // desmonta e monta de novo; a 1ª chamada é cancelada e só a 2ª vai.
  useEffect(() => {
    const id = setTimeout(() => load(TOKEN_PROMPTS[0]), 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shaped = useMemo(() => shape(dist?.candidates ?? [], knobs), [dist, knobs]);
  const coverage = useMemo(() => (dist ? dist.candidates.reduce((s, t) => s + Math.exp(t.logprob), 0) : 0), [dist]);
  const kept = shaped.filter((s) => s.p > 0);
  const totalDraws = Object.values(counts).reduce((a, b) => a + b, 0);
  // O provedor põe o token sorteado na lista mesmo quando ele é um azarão; abaixo de 5% chamamos atenção.
  const sampledP = dist?.sampled ? Math.exp(dist.sampled.logprob) : 1;
  const sampledRare = sampledP < 0.05;

  function draw(n: number) {
    const next = { ...counts };
    let tok = "";
    for (let i = 0; i < n; i++) {
      tok = shaped[sample(shaped)]?.token ?? "";
      next[tok] = (next[tok] ?? 0) + 1;
    }
    setCounts(next);
    setLast(tok);
  }

  const set = (patch: Partial<Knobs>) => {
    setKnobs((k) => ({ ...k, ...patch }));
    setCounts({});
    setLast(undefined);
  };

  return (
    <section className="surface rounded-2xl">
      <header className="px-5 pt-4">
        <h2 className="text-md font-semibold text-primary">1. O sorteio do próximo token</h2>
        <p className="mt-0.5 max-w-3xl text-sm text-tertiary">
          O modelo não escolhe a palavra: ele dá uma probabilidade para cada token possível, e a resposta sai de um sorteio. Os parâmetros
          mudam as chances <em>antes</em> do sorteio. Aqui, uma chamada traz os 20 candidatos mais prováveis do 1º token; o resto da conta
          roda no seu navegador, na hora.
        </p>
      </header>

      <div className="space-y-3 px-5 pt-3">
        <div className="flex flex-wrap gap-1.5">
          {TOKEN_PROMPTS.map((p) => (
            <button
              key={p}
              onClick={() => {
                setPrompt(p);
                load(p);
              }}
              disabled={loading}
              className={cx(
                "max-w-72 truncate rounded-full px-2.5 py-1 text-xs ring-1 outline-brand focus-visible:outline-2",
                p === dist?.prompt ? "bg-brand-secondary text-brand-secondary ring-brand" : "bg-secondary_alt text-tertiary ring-secondary hover:text-secondary",
              )}
              title={p}
            >
              {p}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !loading && prompt.trim() && load()}
            aria-label="Prompt"
            className="min-w-60 flex-1 rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2"
          />
          <button onClick={() => load()} disabled={loading || !prompt.trim()} className={btn("secondary")}>
            <SearchLg className="size-4" /> {loading ? "Buscando…" : "Buscar candidatos"}
          </button>
        </div>
      </div>

      <div className="grid gap-5 px-5 py-4 lg:grid-cols-[320px_1fr]">
        {/* Controles */}
        <div className="space-y-4">
          <Slider
            label="Temperatura"
            hint="divide os logits por T"
            value={knobs.temperature}
            min={0}
            max={2}
            step={0.05}
            display={knobs.temperature === 0 ? "0 (pega o maior)" : num(knobs.temperature)}
            onChange={(v) => set({ temperature: v })}
          />
          <Slider
            label="Top-k"
            hint="só os K primeiros"
            value={knobs.topK}
            min={0}
            max={20}
            step={1}
            display={knobs.topK === 0 ? "desligado" : String(knobs.topK)}
            onChange={(v) => set({ topK: v })}
          />
          <Slider
            label="Top-p"
            hint="os primeiros até somar P"
            value={knobs.topP}
            min={0.05}
            max={1}
            step={0.01}
            display={knobs.topP >= 1 ? "desligado" : num(knobs.topP)}
            onChange={(v) => set({ topP: v })}
          />
          <Slider
            label="Min-p"
            hint="corta < P × favorito"
            value={knobs.minP}
            min={0}
            max={0.5}
            step={0.01}
            display={knobs.minP === 0 ? "desligado" : num(knobs.minP)}
            onChange={(v) => set({ minP: v })}
          />
          <div className="flex flex-wrap gap-1.5">
            {QUICK.map((q) => (
              <button
                key={q.label}
                onClick={() => set(q.knobs)}
                className="rounded-md bg-secondary_alt px-2 py-1 text-xs font-medium text-tertiary ring-1 ring-secondary outline-brand hover:text-secondary focus-visible:outline-2"
              >
                {q.label}
              </button>
            ))}
          </div>

          <dl className="grid grid-cols-3 gap-2 text-xs">
            <Stat label="Sobraram" value={dist ? `${kept.length} de ${shaped.length}` : "—"} />
            <Stat label="Favorito" value={kept[0] ? pct(kept[0].p) : "—"} />
            <Stat label="Incerteza" value={dist ? `${num(entropyBits(shaped.map((s) => s.p)), 1)} bits` : "—"} />
          </dl>

          <div className="flex gap-2">
            <button onClick={() => draw(1)} disabled={!dist} className={btn("primary")}>
              <Dice3 className="size-4" /> Sortear
            </button>
            <button onClick={() => draw(100)} disabled={!dist} className={btn("secondary")}>
              Sortear 100×
            </button>
            {totalDraws > 0 && (
              <button
                onClick={() => {
                  setCounts({});
                  setLast(undefined);
                }}
                className="rounded-md p-2 text-quaternary hover:text-secondary"
                aria-label="Zerar sorteios"
              >
                <RefreshCcw01 className="size-4" />
              </button>
            )}
          </div>
          {last !== undefined && (
            <p className="text-sm text-tertiary">
              Saiu <code className="rounded bg-brand-secondary px-1.5 py-0.5 font-mono font-semibold text-brand-secondary">{showToken(last)}</code>
              {totalDraws > 1 && <span className="text-quaternary"> · {totalDraws} sorteios</span>}
            </p>
          )}
        </div>

        {/* Barras */}
        <div className="min-w-0">
          {error && <p className="mb-2 text-sm text-error-primary">{error}</p>}
          {dist && (
            <p className="mb-2 text-xs text-quaternary">
              Os 20 candidatos somam {pct(coverage)} da probabilidade; o resto fica fora da simulação. Barra clara = chance original; barra
              cheia = chance depois dos parâmetros{totalDraws > 0 && "; o número à direita é quantas vezes saiu"}.
            </p>
          )}
          <ol className={cx("space-y-1 transition-opacity", loading && "opacity-40")}>
            {shaped.map((s, i) => {
              const n = counts[s.token] ?? 0;
              return (
                <li key={`${s.token}-${i}`} className="grid grid-cols-[1.5rem_minmax(5rem,9rem)_1fr_6.5rem_2.5rem] items-center gap-2 text-sm">
                  <span className="text-right text-xs text-quaternary tabular-nums">{i + 1}</span>
                  <code
                    className={cx(
                      "truncate font-mono text-[13px]",
                      s.cut ? "text-quaternary line-through" : last === s.token ? "font-semibold text-brand-secondary" : "text-primary",
                    )}
                    title={JSON.stringify(s.token)}
                  >
                    {showToken(s.token)}
                  </code>
                  <span className="relative h-4 overflow-hidden rounded bg-secondary_alt">
                    <span className="absolute inset-y-0 left-0 rounded bg-brand-solid/20" style={{ width: `${s.base * 100}%` }} />
                    <span
                      className={cx("absolute inset-y-0 left-0 rounded transition-[width] duration-200", s.cut ? "bg-transparent" : "bg-brand-solid")}
                      style={{ width: `${s.p * 100}%` }}
                    />
                  </span>
                  <span className="text-right text-xs tabular-nums">
                    {s.cut ? (
                      <span className="text-quaternary">cortado ({s.cut})</span>
                    ) : (
                      <>
                        <span className="text-quaternary">{pct(s.base)} →</span> <span className="font-semibold text-primary">{pct(s.p)}</span>
                      </>
                    )}
                  </span>
                  <span className="text-right text-xs text-tertiary tabular-nums">{n ? `×${n}` : ""}</span>
                </li>
              );
            })}
          </ol>
          {dist?.sampled && (
            <p className={cx("mt-3 rounded-lg px-3 py-2 text-xs", sampledRare ? "bg-warning-secondary text-warning-primary" : "surface-inset text-tertiary")}>
              Na chamada de verdade (temperatura 1, sem cortes), o modelo sorteou{" "}
              <code className="font-mono font-semibold">{showToken(dist.sampled.token)}</code>, com {pct(sampledP)} de chance
              {sampledRare
                ? ". Saiu um azarão: com temperatura 1 e nenhum corte, isso acontece e pode estragar a resposta inteira. É para isso que existem top-p e min-p (arraste o min-p e veja ele ser cortado)."
                : "."}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

function Slider({
  label,
  hint,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium text-secondary">
          {label} <span className="text-xs font-normal text-quaternary">{hint}</span>
        </span>
        <span className="font-mono text-xs font-semibold text-primary tabular-nums">{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full accent-[var(--color-brand-600)]"
      />
    </label>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface-inset rounded-lg px-2 py-1.5">
      <dt className="text-[11px] text-quaternary">{label}</dt>
      <dd className="font-semibold text-primary tabular-nums">{value}</dd>
    </div>
  );
}
