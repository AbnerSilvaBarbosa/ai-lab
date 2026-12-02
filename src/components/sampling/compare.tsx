"use client";

import { PlayCircle } from "@untitledui/icons";
import { useState } from "react";
import { btn, Segmented } from "@/components/decisions/race";
import { useNow } from "@/components/decisions/shared";
import { fmtMs, fmtUsd } from "@/components/observability/fmt";
import { COMPARE_PROMPTS, PRESETS, type GenParams } from "@/core/sampling/catalog";
import { cx } from "@/utils/cx";

/*
 * Mesmo prompt, parâmetros diferentes, de verdade: cada configuração roda N vezes em paralelo.
 * Com temperatura 0 as N respostas tendem a ser iguais; com temperatura alta, cada uma sai diferente.
 */

type Result = { ok: boolean; text: string; ms: number; cost: number; outputTokens?: number; finishReason?: string; error?: string };
type Cell = { status: "running" | "done"; startedAt: number; result?: Result };

const CUSTOM_ID = "custom";

const DEFAULT_CUSTOM: GenParams = {
  temperature: 1,
  top_p: 1,
  top_k: 0,
  min_p: 0,
  frequency_penalty: 0,
  presence_penalty: 0,
  repetition_penalty: 1,
  max_tokens: 150,
};

export function Compare() {
  const [prompt, setPrompt] = useState(COMPARE_PROMPTS[0]);
  const [times, setTimes] = useState(3);
  const [custom, setCustom] = useState<GenParams>(DEFAULT_CUSTOM);
  const [seed, setSeed] = useState("");
  const [stop, setStop] = useState("");
  const [cells, setCells] = useState<Record<string, Cell[]>>({});
  const [running, setRunning] = useState(false);

  const customParams = (): GenParams => {
    // Só manda o que saiu do padrão: assim o JSON mostra exatamente o que você mexeu.
    const p: GenParams = { max_tokens: custom.max_tokens };
    if (custom.temperature !== 1) p.temperature = custom.temperature;
    if (custom.top_p! < 1) p.top_p = custom.top_p;
    if (custom.top_k! > 0) p.top_k = custom.top_k;
    if (custom.min_p! > 0) p.min_p = custom.min_p;
    if (custom.frequency_penalty) p.frequency_penalty = custom.frequency_penalty;
    if (custom.presence_penalty) p.presence_penalty = custom.presence_penalty;
    if (custom.repetition_penalty !== 1) p.repetition_penalty = custom.repetition_penalty;
    if (seed) p.seed = Number(seed);
    if (stop) p.stop = [stop.replace(/\\n/g, "\n")];
    return p;
  };

  const configs = [
    ...PRESETS.map((p) => ({ id: p.id, label: p.label, why: p.why, params: { ...p.params, max_tokens: 150 } })),
    { id: CUSTOM_ID, label: "Personalizado", why: "Os controles abaixo. Só vai no pedido o que você tirar do padrão.", params: customParams() },
  ];

  async function run() {
    setRunning(true);
    const text = prompt.trim();
    const startedAt = performance.now();
    setCells(Object.fromEntries(configs.map((c) => [c.id, Array.from({ length: times }, () => ({ status: "running" as const, startedAt }))])));
    await Promise.all(
      configs.flatMap((c) =>
        Array.from({ length: times }, async (_, i) => {
          const result: Result = await fetch("/api/sampling/generate", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ prompt: text, params: c.params }),
          })
            .then((r) => r.json())
            .catch((e) => ({ ok: false, text: "", ms: 0, cost: 0, error: String(e) }));
          setCells((all) => {
            const list = [...(all[c.id] ?? [])];
            list[i] = { status: "done", startedAt, result };
            return { ...all, [c.id]: list };
          });
        }),
      ),
    );
    setRunning(false);
  }

  const spent = Object.values(cells)
    .flat()
    .reduce((s, c) => s + (c.result?.cost ?? 0), 0);

  return (
    <section className="surface rounded-2xl">
      <header className="flex flex-wrap items-end justify-between gap-3 px-5 pt-4">
        <div>
          <h2 className="text-md font-semibold text-primary">2. Na prática: o mesmo prompt com parâmetros diferentes</h2>
          <p className="mt-0.5 max-w-3xl text-sm text-tertiary">
            Cada configuração roda {times} vezes, de verdade, no Mistral Nemo. Repare em quanto as respostas de um mesmo cartão variam entre si.
          </p>
        </div>
        {spent > 0 && <span className="text-xs text-tertiary">esta rodada custou {fmtUsd(spent)}</span>}
      </header>

      <div className="space-y-3 px-5 pt-3">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={2}
          aria-label="Prompt da comparação"
          className="w-full resize-y rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2"
        />
        <div className="flex flex-wrap gap-1.5">
          {COMPARE_PROMPTS.map((p) => (
            <button
              key={p}
              onClick={() => setPrompt(p)}
              className="max-w-80 truncate rounded-full bg-secondary_alt px-2.5 py-1 text-xs text-tertiary ring-1 ring-secondary outline-brand hover:text-secondary focus-visible:outline-2"
              title={p}
            >
              {p}
            </button>
          ))}
        </div>

        <details className="surface-inset rounded-xl">
          <summary className="cursor-pointer px-4 py-2.5 text-sm font-semibold text-secondary">Personalizado: todos os parâmetros</summary>
          <div className="grid gap-x-6 gap-y-3 px-4 pb-4 sm:grid-cols-2 lg:grid-cols-4">
            <Num label="temperature" v={custom.temperature!} min={0} max={2} step={0.05} on={(v) => setCustom((c) => ({ ...c, temperature: v }))} />
            <Num label="top_p" v={custom.top_p!} min={0.05} max={1} step={0.01} on={(v) => setCustom((c) => ({ ...c, top_p: v }))} />
            <Num label="top_k" v={custom.top_k!} min={0} max={100} step={1} on={(v) => setCustom((c) => ({ ...c, top_k: v }))} />
            <Num label="min_p" v={custom.min_p!} min={0} max={0.5} step={0.01} on={(v) => setCustom((c) => ({ ...c, min_p: v }))} />
            <Num label="frequency_penalty" v={custom.frequency_penalty!} min={-2} max={2} step={0.1} on={(v) => setCustom((c) => ({ ...c, frequency_penalty: v }))} />
            <Num label="presence_penalty" v={custom.presence_penalty!} min={-2} max={2} step={0.1} on={(v) => setCustom((c) => ({ ...c, presence_penalty: v }))} />
            <Num label="repetition_penalty" v={custom.repetition_penalty!} min={0.5} max={2} step={0.05} on={(v) => setCustom((c) => ({ ...c, repetition_penalty: v }))} />
            <Num label="max_tokens" v={custom.max_tokens!} min={5} max={400} step={5} on={(v) => setCustom((c) => ({ ...c, max_tokens: v }))} />
            <label className="block text-sm">
              <span className="font-mono text-xs text-tertiary">seed</span>
              <input
                value={seed}
                onChange={(e) => setSeed(e.target.value.replace(/\D/g, ""))}
                placeholder="aleatória"
                inputMode="numeric"
                className="mt-1 w-full rounded-lg bg-primary px-3 py-1.5 font-mono text-sm text-primary ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2"
              />
            </label>
            <label className="block text-sm">
              <span className="font-mono text-xs text-tertiary">stop (use \n para quebra de linha)</span>
              <input
                value={stop}
                onChange={(e) => setStop(e.target.value)}
                placeholder="nenhum"
                className="mt-1 w-full rounded-lg bg-primary px-3 py-1.5 font-mono text-sm text-primary ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2"
              />
            </label>
            <button onClick={() => (setCustom(DEFAULT_CUSTOM), setSeed(""), setStop(""))} className={cx(btn("secondary"), "self-end justify-self-start")}>
              Voltar ao padrão
            </button>
          </div>
        </details>

        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <div>
            <span className="mb-1.5 block text-xs font-medium text-tertiary">Vezes por configuração</span>
            <Segmented
              label="Vezes por configuração"
              disabled={running}
              options={[
                { value: 1, label: "1" },
                { value: 3, label: "3" },
              ]}
              value={times}
              onChange={setTimes}
            />
          </div>
          <p className="text-xs text-quaternary">
            {configs.length * times} pedidos · até {custom.max_tokens} tokens no personalizado, 150 nos outros · cada pedido custa menos de US$ 0,00001.
          </p>
          <button onClick={run} disabled={running || !prompt.trim()} className={cx(btn("primary"), "ml-auto")}>
            <PlayCircle className="size-4" /> {running ? "Gerando…" : "Gerar"}
          </button>
        </div>
      </div>

      <div className="grid gap-2.5 px-5 py-4 md:grid-cols-2 xl:grid-cols-3">
        {configs.map((c) => (
          <ConfigCard key={c.id} label={c.label} why={c.why} params={c.params} cells={cells[c.id]} />
        ))}
      </div>
    </section>
  );
}

function ConfigCard({ label, why, params, cells }: { label: string; why: string; params: GenParams; cells?: Cell[] }) {
  const now = useNow(!!cells?.some((c) => c.status === "running"));
  const texts = (cells ?? []).flatMap((c) => (c.result?.ok ? [c.result.text.trim()] : []));
  const distinct = new Set(texts).size;
  return (
    <article className="surface-inset flex min-w-0 flex-col gap-2.5 rounded-xl px-4 py-3">
      <header>
        <p className="flex items-center justify-between gap-2 text-sm font-semibold text-primary">
          {label}
          {texts.length > 1 && (
            <span className={cx("text-xs font-medium", distinct === 1 ? "text-tertiary" : "text-brand-secondary")}>
              {distinct === 1 ? "todas iguais" : `${distinct} de ${texts.length} diferentes`}
            </span>
          )}
        </p>
        <p className="mt-0.5 text-xs text-tertiary">{why}</p>
      </header>
      <pre className="rounded-lg bg-primary px-2.5 py-1.5 font-mono text-[11px] break-words whitespace-pre-wrap text-secondary ring-1 ring-secondary">
        {JSON.stringify(params).replace(/,"/g, ', "').replace(/":/g, '": ')}
      </pre>
      <ol className="space-y-2">
        {(cells ?? []).map((c, i) => (
          <li key={i} className="text-sm">
            {c.status === "running" ? (
              <span className="text-xs text-quaternary">gerando… {fmtMs(now - c.startedAt)}</span>
            ) : c.result?.ok ? (
              <>
                <p className="whitespace-pre-wrap text-secondary">{c.result.text.trim() || <em className="text-quaternary">(vazio)</em>}</p>
                <p className="mt-0.5 text-[11px] text-quaternary tabular-nums">
                  #{i + 1} · {c.result.outputTokens ?? "?"} tokens · {fmtMs(c.result.ms)}
                  {c.result.finishReason === "length" && " · cortado pelo max_tokens"}
                  {c.result.finishReason === "stop" && params.stop && " · parou (stop ou fim)"}
                </p>
              </>
            ) : (
              <p className="text-xs text-error-primary">{c.result?.error ?? "falhou"}</p>
            )}
          </li>
        ))}
        {!cells && <li className="text-xs text-quaternary">Ainda não gerou.</li>}
      </ol>
    </article>
  );
}

function Num({ label, v, min, max, step, on }: { label: string; v: number; min: number; max: number; step: number; on: (v: number) => void }) {
  return (
    <label className="block text-sm">
      <span className="flex justify-between font-mono text-xs text-tertiary">
        {label} <span className="font-semibold text-primary tabular-nums">{String(v).replace(".", ",")}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={v} onChange={(e) => on(Number(e.target.value))} className="mt-1 w-full accent-[var(--color-brand-600)]" />
    </label>
  );
}
