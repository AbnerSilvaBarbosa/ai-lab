"use client";

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { LinkExternal01, MessageChatCircle, XClose } from "@untitledui/icons";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ComboBox } from "@/components/base/select/combobox";
import { Select } from "@/components/base/select/select";
import type { ModelPrice, ObsOverview, ObsRange, RunRecord } from "@/core/observability/types";
import { cx } from "@/utils/cx";
import { fmtInt, perMillion } from "./fmt";
import { ErrorCard, Kpis, ModelTable, Panel, RunsTable, TokensChart, ToolTable } from "./parts";
import { RunDrawer } from "./run-drawer";

const RANGES: { value: ObsRange; label: string }[] = [
  { value: "1h", label: "1 hora" },
  { value: "24h", label: "24 horas" },
  { value: "7d", label: "7 dias" },
  { value: "all", label: "Tudo" },
];

const PRICE_KEY = "ai-lab:obs-price-model";
const POLL_MS = 5000;

export function ObservabilityView() {
  const [range, setRange] = useState<ObsRange>("24h");
  const [chat, setChat] = useState<string>();
  const [live, setLive] = useState(true);
  const [data, setData] = useState<ObsOverview>();
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState<RunRecord | null>(null);

  const [prices, setPrices] = useState<ModelPrice[]>([]);
  const [priceId, setPriceId] = useState<string>();

  const fetchOverview = useCallback(
    async (signal: AbortSignal): Promise<ObsOverview> => {
      const qs = new URLSearchParams({ range, ...(chat && { chat }) });
      const r = await fetch(`/api/observability?${qs}`, { signal, cache: "no-store" });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error ?? r.statusText);
      return body;
    },
    [range, chat],
  );

  // Carrega ao trocar filtro; "ao vivo" refaz a cada 5 s, só com a aba visível.
  useEffect(() => {
    const ctrl = new AbortController();
    const load = () =>
      fetchOverview(ctrl.signal).then(
        (d) => {
          setData(d);
          setError(undefined);
        },
        (e) => !ctrl.signal.aborted && setError(e instanceof Error ? e.message : String(e)),
      );
    load();
    const id = live ? setInterval(() => document.visibilityState === "visible" && load(), POLL_MS) : undefined;
    return () => {
      ctrl.abort();
      clearInterval(id);
    };
  }, [fetchOverview, live]);

  // Preços para "quanto custaria". Padrão: o Claude Sonnet mais novo da lista.
  useEffect(() => {
    fetch("/api/observability/prices")
      .then((r) => (r.ok ? r.json() : []))
      .then((list: ModelPrice[]) => {
        if (!Array.isArray(list) || !list.length) return;
        setPrices(list);
        let saved: string | null = null;
        try {
          saved = localStorage.getItem(PRICE_KEY);
        } catch {}
        // Só a variante padrão (sem ":batch", ":thinking"...), da versão mais alta.
        const sonnet = list
          .filter((p) => /^anthropic\/claude-sonnet-[\d.]+$/.test(p.id))
          .sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }))[0];
        setPriceId(list.some((p) => p.id === saved) ? saved! : (sonnet ?? list[0]).id);
      })
      .catch(() => {});
  }, []);

  const price = useMemo(() => prices.find((p) => p.id === priceId), [prices, priceId]);
  const priceItems = useMemo(
    () => prices.map((p) => ({ id: p.id, label: p.name, supportingText: `$${perMillion(p.prompt)}/$${perMillion(p.completion)}` })),
    [prices],
  );

  const pickPrice = (id: string) => {
    setPriceId(id);
    try {
      localStorage.setItem(PRICE_KEY, id);
    } catch {}
  };

  const empty = data && data.summary.runs === 0;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 pt-[calc(var(--header-h)+1rem)] pb-16">
        <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
          <div className="min-w-0">
            <h1 className="text-display-xs font-semibold tracking-tight text-primary">Observabilidade</h1>
            <p className="mt-1 max-w-3xl text-md text-tertiary">
              Cada chamada do AI SDK, gravada no ClickHouse por uma integração de{" "}
              <code className="rounded-md bg-brand-primary_alt px-1.5 py-0.5 font-mono text-sm text-brand-secondary">telemetry</code>{" "}
              do AI SDK 7: tokens, custo, tempo de cada passo e o que cada ferramenta fez.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setLive((v) => !v)}
              aria-pressed={live}
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-secondary ring-1 ring-primary outline-brand ring-inset transition-colors hover:bg-primary_hover focus-visible:outline-2"
            >
              <span className={cx("size-2 rounded-full", live ? "obs-live bg-success-solid" : "bg-quaternary")} />
              {live ? "Ao vivo" : "Pausado"}
            </button>
            <SegmentedControl
              aria-label="Período"
              value={range}
              onValueChange={(v) => v && setRange(v as ObsRange)}
              className="relative flex rounded-[10px] bg-secondary_alt/70 p-1 ring-1 ring-secondary ring-inset"
            >
              <SegmentedControlIndicator className="obs-seg-indicator absolute rounded-lg bg-primary_alt shadow-sm ring-1 ring-primary ring-inset" />
              {RANGES.map((r) => (
                <SegmentedControlItem
                  key={r.value}
                  value={r.value}
                  className="relative z-10 cursor-pointer rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-quaternary transition-colors outline-brand hover:text-secondary focus-visible:outline-2 data-checked:text-secondary"
                >
                  {r.label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
          </div>
        </div>

        {chat && (
          <div className="flex items-center gap-2 text-sm">
            <span className="text-tertiary">Filtrando a conversa</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-brand-primary_alt py-0.5 pr-1 pl-2.5 font-mono text-xs text-brand-secondary">
              {chat.slice(0, 16)}
              <button
                onClick={() => setChat(undefined)}
                aria-label="Limpar filtro de conversa"
                className="grid size-5 place-items-center rounded-full outline-brand hover:bg-brand-secondary/15 focus-visible:outline-2"
              >
                <XClose className="size-3" />
              </button>
            </span>
          </div>
        )}

        {error && <ErrorCard message={error} />}

        {!data && !error && <LoadingState />}

        {data && (
          <>
            <Kpis data={data} price={price} />

            {empty ? (
              <EmptyState />
            ) : (
              <>
                <div className="grid gap-4 lg:grid-cols-5">
                  <TokensChart data={data} />
                  <ModelTable rows={data.byModel} />
                </div>

                <div className="grid gap-4 lg:grid-cols-5">
                  <div className="lg:col-span-3">
                    <ToolTable rows={data.byTool} />
                  </div>
                  <Panel title="Comparar custo" className="lg:col-span-2">
                    <div className="space-y-2 px-5 pb-5">
                      <p className="text-sm text-tertiary">
                        Os modelos free custam US$ 0. Escolha um modelo pago para ver quanto o mesmo uso de tokens custaria (preços
                        da API pública do OpenRouter).
                      </p>
                      {prices.length > 0 ? (
                        <ComboBox
                          aria-label="Modelo de referência"
                          placeholder="Buscar modelo…"
                          size="sm"
                          shortcut={false}
                          items={priceItems}
                          selectedKey={priceId ?? null}
                          onSelectionChange={(k) => k && pickPrice(String(k))}
                        >
                          {(item) => <Select.Item id={item.id} label={item.label} supportingText={item.supportingText} />}
                        </ComboBox>
                      ) : (
                        <div className="skeleton h-9" />
                      )}
                      <p className="text-xs text-quaternary">US$ por 1 milhão de tokens: entrada / saída.</p>
                    </div>
                  </Panel>
                </div>

                <Panel title="Execuções" meta={`${fmtInt(data.runs.length)} mais recentes · clique para ver a linha do tempo`}>
                  <RunsTable runs={data.runs} onOpen={setOpen} selected={open?.call_id} />
                </Panel>
              </>
            )}

            <DevToolsNote />
          </>
        )}
      </div>

      <RunDrawer
        run={open}
        price={price}
        onClose={() => setOpen(null)}
        onFilterChat={(id) => {
          setChat(id);
          setOpen(null);
        }}
      />
    </div>
  );
}

function LoadingState() {
  return (
    <div role="status" aria-label="Carregando observabilidade" className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, k) => (
          <div key={k} className="surface rounded-2xl px-4 py-3.5">
            <div className="skeleton h-3.5 w-20" />
            <div className="skeleton mt-2.5 h-7 w-24" />
          </div>
        ))}
      </div>
      <div className="surface h-72 rounded-2xl p-5">
        <div className="skeleton h-full" />
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="surface flex flex-col items-center rounded-2xl px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-xl bg-brand-primary_alt text-brand-secondary">
        <MessageChatCircle className="size-6" />
      </span>
      <p className="mt-4 text-lg font-semibold text-primary">Nenhuma chamada neste período</p>
      <p className="mt-1 max-w-md text-sm text-tertiary">
        Faça uma pergunta num dos experimentos. Cada resposta aparece aqui em poucos segundos, com tokens, tempo e ferramentas.
      </p>
      <div className="mt-5 flex gap-2">
        <Link href="/assistant-ui" className="rounded-lg bg-brand-solid px-3.5 py-2 text-sm font-semibold text-white outline-brand hover:bg-brand-solid_hover focus-visible:outline-2 focus-visible:outline-offset-2">
          Abrir assistant-ui
        </Link>
        <Link href="/ui-sdk" className="rounded-lg px-3.5 py-2 text-sm font-semibold text-secondary ring-1 ring-primary outline-brand ring-inset hover:bg-primary_hover focus-visible:outline-2">
          Abrir ui-sdk
        </Link>
      </div>
    </div>
  );
}

function DevToolsNote() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-1 text-sm text-tertiary">
      <p className="min-w-0 flex-1">
        Em desenvolvimento, as mesmas chamadas também vão para o <span className="font-semibold text-secondary">AI SDK DevTools</span>{" "}
        (oficial da Vercel), com o prompt e a resposta crus. Rode <code className="font-mono text-secondary">npm run devtools</code> e abra
        o viewer.
      </p>
      <a
        href="http://localhost:4983"
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold text-brand-secondary outline-brand hover:bg-brand-primary_alt focus-visible:outline-2"
      >
        localhost:4983
        <LinkExternal01 className="size-4" />
      </a>
    </div>
  );
}
