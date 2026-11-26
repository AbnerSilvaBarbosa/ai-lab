"use client";

import { ChevronRight, FilterLines, Monitor01, XClose } from "@untitledui/icons";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Dialog, Heading, Modal, ModalOverlay } from "react-aria-components";
import { Badge } from "@/components/base/badges/badges";
import type { ModelPrice, ObsRunDetail, RunRecord, StepRecord, ToolRecord } from "@/core/observability/types";
import { cx } from "@/utils/cx";
import { SCENARIO_LABEL, estimateCost, fmtInt, fmtMs, fmtTime, fmtTokens, fmtUsd, priceName, shortModel } from "./fmt";
import { StatusDot } from "./parts";

/*
 * Detalhe de um run: métricas, linha do tempo (waterfall) e cada passo com a entrada
 * e a saída das ferramentas. Painel lateral do React Aria (foco preso, Esc fecha).
 */

const cache = new Map<string, ObsRunDetail>();

export function RunDrawer({
  run,
  price,
  onClose,
  onFilterChat,
}: {
  run: RunRecord | null;
  price?: ModelPrice;
  onClose: () => void;
  onFilterChat: (chatId: string) => void;
}) {
  // Mantém o último run durante a animação de saída.
  const [shown, setShown] = useState(run);
  if (run && run !== shown) setShown(run);

  return (
    <ModalOverlay
      isOpen={!!run}
      onOpenChange={(open) => !open && onClose()}
      isDismissable
      className="obs-overlay fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]"
    >
      <Modal className="obs-drawer glass-strong fixed inset-y-2 right-2 flex w-[min(720px,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl outline-hidden">
        <Dialog aria-label="Detalhe da execução" className="flex min-h-0 flex-1 flex-col outline-hidden">
          {/* key: cada run começa com estado limpo (sem resetar estado dentro de efeito). */}
          {shown && <Body key={shown.call_id} run={shown} price={price} onClose={onClose} onFilterChat={onFilterChat} />}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

function Body({
  run,
  price,
  onClose,
  onFilterChat,
}: {
  run: RunRecord;
  price?: ModelPrice;
  onClose: () => void;
  onFilterChat: (chatId: string) => void;
}) {
  const [detail, setDetail] = useState<ObsRunDetail | null>(cache.get(run.call_id) ?? null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (cache.has(run.call_id)) return;
    const ctrl = new AbortController();
    fetch(`/api/observability/runs/${encodeURIComponent(run.call_id)}`, { signal: ctrl.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? r.statusText);
        cache.set(run.call_id, body);
        setDetail(body);
      })
      .catch((e) => !ctrl.signal.aborted && setError(String(e.message ?? e)));
    return () => ctrl.abort();
  }, [run.call_id]);

  const estimate = estimateCost(run, price);

  return (
    <>
      <header className="flex items-start gap-3 border-b border-secondary/70 px-5 pt-4 pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge type="pill-color" color="brand" size="sm">
              {SCENARIO_LABEL[run.scenario] ?? run.scenario}
            </Badge>
            {run.kind === "tool-result" && (
              <Badge type="pill-color" color="gray" size="sm">
                continuação após ferramenta do navegador
              </Badge>
            )}
            <StatusDot status={run.status} />
          </div>
          <Heading slot="title" className="mt-2 line-clamp-3 text-lg font-semibold text-primary">
            {run.prompt || "Sem texto do pedido"}
          </Heading>
          <p className="mt-1 text-xs text-quaternary tabular-nums">
            {fmtTime(run.started_at)} · {run.model} · turno {run.turn} · {run.engine}
            {run.prompt_version != null && ` · prompt ${run.prompt_version === 0 ? "rascunho" : `v${run.prompt_version}`} (${run.prompt_store})`}
            {run.source === "sandbox" && " · sandbox"}
          </p>
        </div>
        <button
          onClick={onClose}
          aria-label="Fechar"
          className="grid size-9 shrink-0 place-items-center rounded-lg text-quaternary outline-brand transition-colors hover:bg-primary_hover hover:text-secondary focus-visible:outline-2"
        >
          <XClose className="size-5" />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <Metric label="Duração total" value={fmtMs(run.duration_ms)} hint={`${run.steps} passo${run.steps === 1 ? "" : "s"}`} />
          <Metric label="Até o 1º token" value={fmtMs(run.ttft_ms)} hint="espera antes de gerar" />
          <Metric label="Fim" value={run.finish_reason || "—"} hint="motivo de parada" />
          <Metric
            label="Entrada"
            value={`${fmtInt(run.input_tokens)} tok`}
            hint={run.cached_tokens ? `${fmtInt(run.cached_tokens)} do cache` : "sem cache"}
          />
          <Metric
            label="Saída"
            value={`${fmtInt(run.output_tokens)} tok`}
            hint={run.reasoning_tokens ? `${fmtInt(run.reasoning_tokens)} de raciocínio` : "texto + ferramentas"}
          />
          <Metric
            label="Custo"
            value={fmtUsd(run.cost_usd)}
            hint={price ? `${fmtUsd(estimate)} no ${priceName(price)}` : undefined}
          />
        </div>

        {run.error && (
          <p className="rounded-xl bg-error-primary px-3.5 py-2.5 font-mono text-xs break-words text-error-primary">{run.error}</p>
        )}

        <section>
          <h3 className="mb-2 text-sm font-semibold text-secondary">Linha do tempo</h3>
          {detail ? (
            <Waterfall run={run} steps={detail.steps} tools={detail.tools} />
          ) : error ? (
            <p className="text-sm text-error-primary">{error}</p>
          ) : (
            <div className="space-y-2">
              {[0, 1, 2].map((k) => (
                <div key={k} className="skeleton h-5" />
              ))}
            </div>
          )}
        </section>

        {detail && (
          <section>
            <h3 className="mb-2 text-sm font-semibold text-secondary">Passos</h3>
            <div className="space-y-2">
              {detail.steps.map((s) => (
                <StepDetails key={s.step} step={s} tools={detail.tools.filter((t) => t.step === s.step)} />
              ))}
            </div>
          </section>
        )}
      </div>

      <footer className="flex items-center justify-between gap-3 border-t border-secondary/70 px-5 py-3 text-xs text-quaternary">
        <span className="truncate font-mono" title={run.call_id}>
          {run.call_id}
        </span>
        <button
          onClick={() => onFilterChat(run.chat_id)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-brand-secondary outline-brand transition-colors hover:bg-brand-primary_alt focus-visible:outline-2"
        >
          <FilterLines className="size-4" />
          Ver só esta conversa
        </button>
      </footer>
    </>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: ReactNode }) {
  return (
    <div className="surface-inset min-w-0 rounded-xl px-3.5 py-2.5">
      <p className="text-xs font-medium text-tertiary">{label}</p>
      <p className="mt-0.5 truncate text-md font-semibold text-primary tabular-nums" title={value}>
        {value}
      </p>
      {hint && <p className="truncate text-xs text-quaternary">{hint}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ Waterfall */

type Row =
  | { kind: "step"; key: string; label: string; sub: string; start: number; dur: number; ttft: number | null }
  | { kind: "tool"; key: string; label: string; start: number; dur: number | null; status: ToolRecord["status"] };

function Waterfall({ run, steps, tools }: { run: RunRecord; steps: StepRecord[]; tools: ToolRecord[] }) {
  const t0 = run.started_at;
  const rows: Row[] = [];
  for (const s of steps) {
    rows.push({
      kind: "step",
      key: `s${s.step}`,
      label: `Passo ${s.step + 1}`,
      // O modelo só aparece quando difere do pedido (ex.: o roteador openrouter/free escolheu outro).
      sub: s.model === run.model ? "" : shortModel(s.model),
      start: s.started_at - t0,
      dur: s.response_ms || s.duration_ms,
      ttft: s.ttft_ms,
    });
    for (const t of tools.filter((x) => x.step === s.step)) {
      rows.push({
        kind: "tool",
        key: t.tool_call_id,
        label: t.tool_name,
        start: t.status === "client" ? s.started_at - t0 + s.duration_ms : t.started_at - t0,
        dur: t.duration_ms,
        status: t.status,
      });
    }
  }
  const total = Math.max(run.duration_ms, ...rows.map((r) => r.start + (r.dur ?? 0)), 1);
  const pct = (ms: number) => `${Math.max(0, Math.min(100, (ms / total) * 100))}%`;

  return (
    <div className="surface-inset rounded-xl px-3.5 pt-3 pb-2.5">
      <div className="space-y-1.5">
        {rows.map((r, i) => (
          <div key={r.key} className="grid grid-cols-[6.5rem_1fr] items-center gap-3 sm:grid-cols-[9.5rem_1fr]">
            <div className={cx("min-w-0 truncate text-xs", r.kind === "tool" ? "pl-3 font-mono text-tertiary" : "font-semibold text-secondary")}>
              {r.kind === "tool" && <span className="mr-1 text-quaternary">└</span>}
              {r.label}
              {r.kind === "step" && <span className="ml-1.5 font-normal text-quaternary">{r.sub}</span>}
            </div>
            <div className="relative h-5">
              {r.kind === "tool" && r.status === "client" ? (
                <span
                  className="absolute top-0 inline-flex h-5 items-center gap-1 rounded-md border border-dashed border-secondary px-1.5 text-[11px] whitespace-nowrap text-tertiary"
                  style={{ left: `min(${pct(r.start)}, calc(100% - 9rem))` }}
                >
                  <Monitor01 className="size-3" />
                  roda no navegador
                </span>
              ) : (
                <div
                  className={cx(
                    "obs-bar absolute top-0.5 flex h-4 overflow-hidden rounded",
                    r.kind === "step" ? "bg-brand-solid" : r.status === "error" ? "bg-error-solid" : "bg-success-solid",
                  )}
                  style={{ left: pct(r.start), width: `max(3px, ${pct(r.dur ?? 0)})`, "--i": i } as CSSProperties}
                  title={`${r.label}: ${fmtMs(r.dur)}`}
                >
                  {/* Parte clara = esperando o 1º token; parte cheia = gerando. */}
                  {r.kind === "step" && r.ttft != null && r.dur > 0 && (
                    <span className="h-full bg-white/45" style={{ width: `${Math.min(100, (r.ttft / r.dur) * 100)}%` }} />
                  )}
                </div>
              )}
              {(r.kind === "step" || r.status !== "client") && <DurLabel start={r.start} dur={r.dur ?? 0} total={total} />}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2.5 grid grid-cols-[6.5rem_1fr] gap-3 border-t sm:grid-cols-[9.5rem_1fr] border-secondary/70 pt-1.5">
        <span />
        <div className="flex justify-between text-[11px] text-quaternary tabular-nums">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <span key={f} className={f === 0.25 || f === 0.75 ? "max-sm:hidden" : undefined}>
              {fmtMs(total * f)}
            </span>
          ))}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-quaternary">
        <Legend className="bg-brand-solid/45">esperando o 1º token</Legend>
        <Legend className="bg-brand-solid">modelo gerando</Legend>
        <Legend className="bg-success-solid">ferramenta no servidor</Legend>
      </div>
    </div>
  );
}

/** Duração ao lado da barra; perto da borda direita, vai para a esquerda dela (nunca em cima). */
function DurLabel({ start, dur, total }: { start: number; dur: number; total: number }) {
  const startPct = (start / total) * 100;
  const endPct = ((start + dur) / total) * 100;
  const flip = endPct > 82;
  return (
    <span
      className="absolute top-0 text-[11px] leading-5 whitespace-nowrap text-quaternary tabular-nums"
      style={flip ? { right: `calc(${100 - startPct}% + 6px)` } : { left: `calc(${endPct}% + 6px)` }}
    >
      {fmtMs(dur)}
    </span>
  );
}

function Legend({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={cx("size-2 rounded-sm", className)} />
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ Passos */

function StepDetails({ step, tools }: { step: StepRecord; tools: ToolRecord[] }) {
  return (
    <details className="group surface-inset overflow-hidden rounded-xl">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 text-sm outline-brand focus-visible:outline-2 focus-visible:-outline-offset-2">
        <ChevronRight className="size-4 shrink-0 text-quaternary transition-transform duration-150 group-open:rotate-90" />
        <span className="shrink-0 font-semibold text-primary">Passo {step.step + 1}</span>
        <span className="truncate text-tertiary max-sm:hidden">{step.tool_calls.length ? step.tool_calls.join(", ") : "resposta em texto"}</span>
        <span className="ml-auto shrink-0 text-xs text-quaternary tabular-nums">
          {fmtTokens(step.input_tokens)} → {fmtTokens(step.output_tokens)} tok · {fmtMs(step.duration_ms)}
          {step.output_tps ? ` · ${step.output_tps} tok/s` : ""}
        </span>
      </summary>
      <div className="space-y-3 border-t border-secondary/70 px-3.5 py-3">
        <p className="text-xs text-quaternary">
          Fim: <span className="font-mono text-tertiary">{step.finish_reason}</span> · resposta {fmtMs(step.response_ms)} · 1º token{" "}
          {fmtMs(step.ttft_ms)}
          {step.reasoning_tokens ? ` · ${fmtInt(step.reasoning_tokens)} tokens de raciocínio` : ""}
          {step.cost_usd ? ` · ${fmtUsd(step.cost_usd)}` : ""}
        </p>
        {step.text && <p className="text-sm whitespace-pre-wrap text-secondary">{step.text}</p>}
        {tools.map((t) => (
          <div key={t.tool_call_id} className="rounded-lg ring-1 ring-secondary">
            <div className="flex items-center gap-2 border-b border-secondary/70 px-3 py-1.5 text-xs">
              <span className="font-mono font-semibold text-primary">{t.tool_name}</span>
              <span className="text-quaternary">
                {t.status === "client" ? "executada no navegador" : t.status === "error" ? "erro" : fmtMs(t.duration_ms)}
              </span>
            </div>
            <Code label="entrada" value={t.input} />
            {t.output && <Code label="saída" value={t.output} />}
            {t.error && <p className="px-3 py-2 font-mono text-xs break-words text-error-primary">{t.error}</p>}
          </div>
        ))}
      </div>
    </details>
  );
}

function Code({ label, value }: { label: string; value: string }) {
  let pretty = value;
  try {
    pretty = JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    /* texto cortado (…) não é JSON válido: mostra como veio */
  }
  return (
    <div className="px-3 py-2">
      <p className="mb-1 text-[11px] font-semibold tracking-wide text-quaternary uppercase">{label}</p>
      <pre className="max-h-56 overflow-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-secondary">{pretty}</pre>
    </div>
  );
}
