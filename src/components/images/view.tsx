"use client";

import { AlertTriangle, Download01, Image01, LinkExternal01, Shuffle01, XClose } from "@untitledui/icons";
import { useEffect, useRef, useState } from "react";
import { btn, Segmented } from "@/components/decisions/race";
import { useNow } from "@/components/decisions/shared";
import { fmtMs } from "@/components/observability/fmt";
import {
  IMAGE_ENGINES,
  PROMPT_IDEAS,
  SIZES,
  type ImageEngineId,
  type ImageEngineStatus,
  type ImageRun,
  type SizeId,
} from "@/core/images/catalog";
import { cx } from "@/utils/cx";

/*
 * Mesmo prompt em todos os geradores ao mesmo tempo, lado a lado, com o tempo de cada um.
 * Cada geração vira uma linha do histórico (a mais nova em cima). Nada é gravado: recarregou, sumiu.
 */

type Cell = { status: "running" | "done"; startedAt: number; run?: ImageRun };
type Batch = { id: number; prompt: string; size: SizeId; cells: Partial<Record<ImageEngineId, Cell>> };

const info = (id: ImageEngineId) => IMAGE_ENGINES.find((e) => e.id === id)!;

function useImageStatus() {
  const [status, setStatus] = useState<ImageEngineStatus[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/images/engines")
        .then((r) => r.json())
        .then((s: ImageEngineStatus[]) => alive && setStatus(s))
        .catch(() => {});
    load();
    // O modelo local leva um tempo para carregar: atualiza sozinho até ficar pronto.
    const id = setInterval(load, 5_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return status;
}

export function ImagesView() {
  const status = useImageStatus();
  const [prompt, setPrompt] = useState(PROMPT_IDEAS[0]);
  const [size, setSize] = useState<SizeId>("square");
  const [seed, setSeed] = useState("");
  const [off, setOff] = useState<Partial<Record<ImageEngineId, boolean>>>({});
  const [batches, setBatches] = useState<Batch[]>([]);
  const [zoom, setZoom] = useState<ImageRun | null>(null);
  const nextId = useRef(1);

  const online = (id: ImageEngineId) => !!status?.find((s) => s.id === id)?.online;
  const chosen = IMAGE_ENGINES.map((e) => e.id).filter((id) => online(id) && !off[id]);

  function generate() {
    const id = nextId.current++;
    const text = prompt.trim();
    const startedAt = performance.now();
    setBatches((b) => [
      { id, prompt: text, size, cells: Object.fromEntries(chosen.map((e) => [e, { status: "running", startedAt }])) },
      ...b,
    ]);
    for (const engine of chosen) {
      fetch("/api/images", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ engine, prompt: text, size, seed }),
      })
        .then((r) => r.json() as Promise<ImageRun>)
        .catch((err) => ({ engine, ok: false, ms: 0, error: String(err) }) as ImageRun)
        .then((run) =>
          setBatches((all) =>
            all.map((b) => (b.id === id ? { ...b, cells: { ...b.cells, [engine]: { status: "done", startedAt, run } } } : b)),
          ),
        );
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 pt-[calc(var(--header-h)+1rem)] pb-16">
        <div className="max-w-3xl pt-2">
          <h1 className="text-display-xs font-semibold tracking-tight text-primary">Imagens</h1>
          <p className="mt-1 text-md text-tertiary">
            Geração de imagem sem pagar: um modelo aberto rodando no seu Mac contra duas opções grátis na nuvem. O mesmo prompt
            vai para todos ao mesmo tempo.
          </p>
        </div>

        <div className="grid gap-2.5 md:grid-cols-3">
          {IMAGE_ENGINES.map((e) => {
            const s = status?.find((x) => x.id === e.id);
            const label = !s ? "…" : s.online ? (e.where === "local" ? "no ar" : "pronto") : s.loading ? "carregando" : e.id === "cloudflare" ? "sem chave" : "fora do ar";
            return (
              <article key={e.id} className="surface flex min-w-0 gap-3 rounded-2xl px-4 py-3.5">
                <Mark id={e.id} className="size-9 text-sm" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-semibold text-primary">
                    {e.label}
                    <span className="flex items-center gap-1 text-xs font-medium text-tertiary">
                      <span
                        aria-hidden
                        className={cx(
                          "size-2 rounded-full",
                          !s ? "bg-fg-quaternary/40" : s.online ? "bg-success-solid" : s.loading ? "animate-pulse bg-warning-solid" : "bg-fg-quaternary",
                        )}
                      />
                      {label}
                    </span>
                    <a href={e.link} target="_blank" rel="noreferrer" className="ml-auto text-quaternary hover:text-secondary" aria-label={`Sobre ${e.label}`}>
                      <LinkExternal01 className="size-3.5" />
                    </a>
                  </p>
                  <p className="mt-0.5 text-xs text-quaternary">
                    {e.model} · {e.license} · {e.cost}
                  </p>
                  <p className="mt-1.5 line-clamp-2 text-xs text-tertiary">{e.blurb}</p>
                  {s && (
                    <p className="mt-1.5 truncate font-mono text-[11px] text-quaternary" title={s.detail}>
                      {s.detail}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <section className="surface space-y-3 rounded-2xl px-5 py-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-tertiary">Prompt</span>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && chosen.length && prompt.trim()) generate();
              }}
              rows={3}
              className="w-full resize-y rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2"
            />
          </label>
          <div className="flex flex-wrap gap-1.5">
            <span className="py-1 text-xs text-quaternary">Ideias:</span>
            {PROMPT_IDEAS.map((p) => (
              <button
                key={p}
                onClick={() => setPrompt(p)}
                className="max-w-64 truncate rounded-full bg-secondary_alt px-2.5 py-1 text-xs text-tertiary ring-1 ring-secondary outline-brand hover:text-secondary focus-visible:outline-2"
                title={p}
              >
                {p}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
            <div>
              <span className="mb-1.5 block text-xs font-medium text-tertiary">Formato</span>
              <Segmented label="Formato" options={SIZES.map((s) => ({ value: s.id, label: s.label }))} value={size} onChange={setSize} />
            </div>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-tertiary">Semente (vazio = aleatória)</span>
              <span className="flex items-center gap-1">
                <input
                  value={seed}
                  onChange={(e) => setSeed(e.target.value.replace(/\D/g, ""))}
                  inputMode="numeric"
                  placeholder="aleatória"
                  className="w-32 rounded-lg bg-primary px-3 py-1.5 font-mono text-sm text-primary shadow-xs ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2"
                />
                {seed && (
                  <button onClick={() => setSeed("")} className="rounded-md p-1.5 text-quaternary hover:text-secondary" aria-label="Voltar para aleatória">
                    <Shuffle01 className="size-4" />
                  </button>
                )}
              </span>
            </label>
            <fieldset>
              <legend className="mb-1.5 block text-xs font-medium text-tertiary">Gerar em</legend>
              <div className="flex flex-wrap gap-3 py-1.5">
                {IMAGE_ENGINES.map((e) => (
                  <label key={e.id} className={cx("flex items-center gap-1.5 text-sm", online(e.id) ? "text-secondary" : "text-quaternary")}>
                    <input
                      type="checkbox"
                      disabled={!online(e.id)}
                      checked={online(e.id) && !off[e.id]}
                      onChange={(ev) => setOff((o) => ({ ...o, [e.id]: !ev.target.checked }))}
                      className="size-4 accent-[var(--color-brand-600)]"
                    />
                    {e.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <button onClick={generate} disabled={!chosen.length || !prompt.trim()} className={cx(btn("primary"), "ml-auto")}>
              <Image01 className="size-4" /> Gerar
              <kbd className="ml-1 hidden rounded bg-white/15 px-1 font-sans text-[11px] sm:inline">⌘↵</kbd>
            </button>
          </div>
          {status && !online("local") && (
            <p className="flex items-start gap-1.5 text-xs text-tertiary">
              <AlertTriangle className="mt-px size-3.5 shrink-0 text-fg-warning-primary" />
              <span>
                Para o modelo local: <code className="font-mono text-secondary">npm run imagem:preparar</code> uma vez (baixa o FLUX.2
                klein 4B, ~16 GB, e salva comprimido) e depois <code className="font-mono text-secondary">npm run imagem</code> em outro
                terminal.
              </span>
            </p>
          )}
        </section>

        {batches.length === 0 ? (
          <div className="surface-inset grid place-items-center rounded-2xl px-5 py-14 text-center text-sm text-quaternary">
            As imagens aparecem aqui, uma coluna por gerador, com o tempo de cada um.
          </div>
        ) : (
          batches.map((b, i) => <BatchRow key={b.id} batch={b} latest={i === 0} onZoom={setZoom} onSeed={(s) => setSeed(String(s))} />)
        )}
      </div>
      {zoom?.image && <Lightbox run={zoom} onClose={() => setZoom(null)} />}
    </div>
  );
}

function BatchRow({ batch, latest, onZoom, onSeed }: { batch: Batch; latest: boolean; onZoom: (r: ImageRun) => void; onSeed: (s: number) => void }) {
  const engines = IMAGE_ENGINES.map((e) => e.id).filter((id) => batch.cells[id]);
  const size = SIZES.find((s) => s.id === batch.size)!;
  return (
    <section className={cx("surface rounded-2xl px-5 py-4", !latest && "opacity-90")}>
      <p className="line-clamp-2 text-sm text-secondary" title={batch.prompt}>
        {batch.prompt}
      </p>
      <p className="mt-0.5 text-xs text-quaternary">
        {size.label} · {size.width}×{size.height}
      </p>
      <div className={cx("mt-3 grid gap-4", engines.length > 1 && "sm:grid-cols-2", engines.length > 2 && "lg:grid-cols-3")}>
        {engines.map((id) => (
          <CellView key={id} id={id} cell={batch.cells[id]!} aspect={`${size.width} / ${size.height}`} onZoom={onZoom} onSeed={onSeed} />
        ))}
      </div>
    </section>
  );
}

function CellView({
  id,
  cell,
  aspect,
  onZoom,
  onSeed,
}: {
  id: ImageEngineId;
  cell: Cell;
  aspect: string;
  onZoom: (r: ImageRun) => void;
  onSeed: (s: number) => void;
}) {
  const now = useNow(cell.status === "running");
  const run = cell.run;
  const e = info(id);
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex items-center gap-2 text-sm">
        <Mark id={id} />
        <span className="font-semibold text-primary">{e.label}</span>
        <span className="ml-auto font-mono text-sm tabular-nums text-secondary">
          {cell.status === "running" ? fmtMs(now - cell.startedAt) : fmtMs(run?.ms)}
        </span>
      </figcaption>

      <div
        className="surface-inset relative grid w-full place-items-center overflow-hidden rounded-xl"
        style={{ aspectRatio: run?.ok && run.width && run.height ? `${run.width} / ${run.height}` : aspect }}
      >
        {cell.status === "running" ? (
          <div className="flex flex-col items-center gap-2 text-xs text-quaternary">
            <span className="size-6 animate-spin rounded-full border-2 border-fg-quaternary/30 border-t-brand-solid" />
            gerando…
          </div>
        ) : run?.ok && run.image ? (
          <button onClick={() => onZoom(run)} className="size-full cursor-zoom-in outline-brand focus-visible:outline-2" aria-label="Ver em tamanho grande">
            {/* eslint-disable-next-line @next/next/no-img-element -- data URL gerada na hora */}
            <img src={run.image} alt={`Imagem gerada por ${e.label}`} className="size-full object-cover" />
          </button>
        ) : (
          <p className="flex max-w-[85%] items-start gap-1.5 text-xs text-error-primary">
            <AlertTriangle className="mt-px size-3.5 shrink-0" />
            {run?.error ?? "falhou"}
          </p>
        )}
      </div>

      {run?.ok && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-quaternary">
          <span className="truncate">{run.model}</span>
          {run.width && (
            <span>
              {run.width}×{run.height}
            </span>
          )}
          {run.steps && <span>{run.steps} passos</span>}
          {run.genMs != null && <span title="só a geração, sem rede nem fila">geração {fmtMs(run.genMs)}</span>}
          {run.peakGb != null && <span title="pico de memória do MLX">pico {run.peakGb.toLocaleString("pt-BR")} GB</span>}
          {run.seed != null && (
            <button onClick={() => onSeed(run.seed!)} className="font-mono hover:text-secondary" title="Usar esta semente na próxima geração">
              seed {run.seed}
            </button>
          )}
          {run.image && (
            <a href={run.image} download={`${id}-${run.seed ?? "img"}.${run.image.startsWith("data:image/png") ? "png" : "jpg"}`} className="ml-auto flex items-center gap-1 hover:text-secondary">
              <Download01 className="size-3.5" /> baixar
            </a>
          )}
        </div>
      )}
    </figure>
  );
}

function Lightbox({ run, onClose }: { run: ImageRun; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal aria-label="Imagem em tamanho grande" onClick={onClose} className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-sm">
      <button onClick={onClose} className="absolute top-4 right-4 rounded-lg bg-white/10 p-2 text-white hover:bg-white/20" aria-label="Fechar">
        <XClose className="size-5" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element -- data URL gerada na hora */}
      <img src={run.image} alt="" onClick={(e) => e.stopPropagation()} className="max-h-full max-w-full rounded-xl shadow-2xl" />
    </div>
  );
}

function Mark({ id, className }: { id: ImageEngineId; className?: string }) {
  const e = info(id);
  return (
    <span
      aria-hidden
      className={cx(
        "grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold",
        e.where === "local" ? "bg-brand-solid text-white" : "bg-tertiary text-secondary",
        className,
      )}
    >
      {e.mark}
    </span>
  );
}
