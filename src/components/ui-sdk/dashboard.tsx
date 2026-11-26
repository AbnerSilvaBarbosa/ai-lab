"use client";

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemIndicator,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { Check } from "@untitledui/icons";
import { useEffect, useState } from "react";
import type { DashboardData } from "@/core/dashboard/query";
import {
  CATEGORIAS,
  CONTROL_LABELS,
  DIMENSOES,
  GRAFICOS,
  METRICAS,
  PERIODOS,
  type DashboardState,
} from "@/core/dashboard/spec";
import { ToolError } from "@/components/genui/card";
import { ChartCard } from "@/components/genui/chart-card";
import { DataTable } from "@/components/genui/data-table";
import { KpiCards } from "@/components/genui/kpi-cards";

/*
 * Painel feito com componentes ui-sdk. Ele funciona sozinho (a pessoa pode mexer),
 * e o agente mexe NOS MESMOS controles pela ponte (snapshot/act/query).
 * O rótulo de cada controle é como o agente o encontra.
 */

type Props = { state: DashboardState; onChange: (patch: Partial<DashboardState>) => void };

export function Dashboard({ state, onChange }: Props) {
  const { data, error, loading } = useDashboardData(state);
  const metrica = METRICAS.find((m) => m.value === state.metrica)!;
  const dimensao = DIMENSOES.find((d) => d.value === state.dimensao)!;
  const categoria = CATEGORIAS.find((c) => c.value === state.categoria)!;
  const periodo = PERIODOS.find((p) => p.value === state.periodo)!;

  // Quando o AGENTE muda um controle, ele acende por um instante (cada mudança remonta o anel).
  const [flash, setFlash] = useState<Partial<Record<keyof DashboardState, number>>>({});
  function change<K extends keyof DashboardState>(key: K, value: DashboardState[K], source?: string) {
    onChange({ [key]: value } as Partial<DashboardState>);
    if (source === "agent") setFlash((f) => ({ ...f, [key]: (f[key] ?? 0) + 1 }));
  }
  const ring = (key: keyof DashboardState) => (flash[key] ? <span key={flash[key]} className="agent-flash" /> : null);

  return (
    <div className="flex flex-col gap-4">
      <div className="glass-strong grid gap-5 rounded-2xl p-5 sm:grid-cols-2 lg:grid-flow-row-dense lg:grid-cols-6">
        <Segmented
          label={CONTROL_LABELS.metrica}
          options={METRICAS}
          value={state.metrica}
          onChange={(v, src) => change("metrica", v as DashboardState["metrica"], src)}
          flash={ring("metrica")}
          className="sm:col-span-2 lg:col-span-6"
        />
        <Dropdown
          label={CONTROL_LABELS.dimensao}
          options={DIMENSOES}
          value={state.dimensao}
          onChange={(v, src) => change("dimensao", v as DashboardState["dimensao"], src)}
          flash={ring("dimensao")}
        />
        <Dropdown
          label={CONTROL_LABELS.categoria}
          options={CATEGORIAS}
          value={state.categoria}
          onChange={(v, src) => change("categoria", v as DashboardState["categoria"], src)}
          flash={ring("categoria")}
        />
        <Segmented
          label={CONTROL_LABELS.periodo}
          options={PERIODOS}
          value={state.periodo}
          onChange={(v, src) => change("periodo", v as DashboardState["periodo"], src)}
          flash={ring("periodo")}
          className="lg:col-span-3"
        />
        <Segmented
          label={CONTROL_LABELS.grafico}
          options={GRAFICOS}
          value={state.grafico}
          onChange={(v, src) => change("grafico", v as DashboardState["grafico"], src)}
          flash={ring("grafico")}
          className="lg:col-span-3"
        />
        <label className="surface-inset relative flex cursor-pointer items-center justify-between gap-3 self-end rounded-xl px-3.5 py-2.5 text-sm font-medium text-secondary sm:col-span-2 lg:col-span-2">
          {ring("mostrarTabela")}
          {CONTROL_LABELS.mostrarTabela}
          <Switch
            checked={state.mostrarTabela}
            onCheckedChange={(checked, details) => change("mostrarTabela", checked, details.source)}
            className="relative h-6 w-11 shrink-0 cursor-pointer rounded-full bg-tertiary p-0.5 transition-colors duration-150 ease-linear outline-brand focus-visible:outline-2 focus-visible:outline-offset-2 data-checked:bg-brand-solid"
          >
            <SwitchThumb className="block size-5 rounded-full bg-white shadow-sm transition-transform duration-150 ease-linear data-checked:translate-x-5" />
          </Switch>
        </label>
      </div>

      {error && <ToolError label="Consulta do painel" error={error} />}
      {!data && loading && (
        <p role="status" className="surface-inset rounded-2xl px-4 py-3 text-sm">
          <span className="text-shimmer font-medium">Carregando dados do ClickHouse…</span>
        </p>
      )}

      {data && (
        <div className={`flex flex-col gap-4 transition-opacity ${loading ? "opacity-60" : ""}`}>
          <KpiCards
            output={{
              title: `${categoria.label === "Todas" ? "Todas as categorias" : categoria.label} · ${periodo.label}`,
              sql: data.sql,
              values: data.kpis,
              elapsedMs: data.elapsedMs,
              items: METRICAS.map((m) => ({ key: m.value, label: m.label, format: m.format })),
            }}
          />
          <ChartCard
            output={{
              title: `${metrica.label} por ${dimensao.label.toLowerCase()}`,
              description: `${categoria.label === "Todas" ? "Todas as categorias" : categoria.label} · ${periodo.label}${dimensao.temporal ? "" : " · top 15"}`,
              chartType: state.grafico,
              sql: data.sql,
              xKey: "grupo",
              series: [{ key: "valor", label: metrica.label }],
              valueFormat: metrica.format,
              data: data.data,
              elapsedMs: data.elapsedMs,
            }}
          />
          {state.mostrarTabela && (
            <DataTable
              output={{
                title: "Dados do gráfico",
                sql: data.sql,
                rows: data.data,
                elapsedMs: data.elapsedMs,
                columns: [
                  { key: "grupo", label: dimensao.label, format: "text" },
                  { key: "valor", label: metrica.label, format: metrica.format },
                ],
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

function useDashboardData(state: DashboardState) {
  const [data, setData] = useState<DashboardData>();
  const [error, setError] = useState<string>();
  const { metrica, dimensao, categoria, periodo } = state;
  const qs = new URLSearchParams({ metrica, dimensao, categoria, periodo }).toString();
  // "carregando" = a última resposta ainda não é a dos filtros atuais
  const [loadedQs, setLoadedQs] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/dashboard?${qs}`, { signal: controller.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? res.statusText);
        setData(json);
        setError(undefined);
        setLoadedQs(qs);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        setError(String(e.message ?? e));
        setLoadedQs(qs);
      });
    return () => controller.abort();
  }, [qs]);

  return { data, error, loading: loadedQs !== qs };
}

type Option = { readonly value: string; readonly label: string };

function Segmented({
  label,
  options,
  value,
  onChange,
  flash,
  className = "",
}: {
  label: string;
  options: readonly Option[];
  value: string;
  onChange: (value: string, source?: string) => void;
  flash?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`relative flex flex-col gap-1.5 ${className}`}>
      {flash}
      <span className="text-sm font-medium text-secondary">{label}</span>
      <SegmentedControl
        aria-label={label}
        value={value}
        onValueChange={(v, details) => v && onChange(v, details.source)}
        className="relative flex w-full rounded-[10px] bg-secondary_alt/70 p-1 ring-1 ring-secondary ring-inset"
      >
        {/* Sem transição de propósito: a ponte do agente espera transições terminarem a cada passo
            (com ela, ~1s por passo; sem ela, ~50ms). O anel .agent-flash já mostra o que o agente mudou. */}
        <SegmentedControlIndicator className="absolute rounded-lg bg-primary_alt shadow-sm ring-1 ring-primary ring-inset" />
        {options.map((o) => (
          <SegmentedControlItem
            key={o.value}
            value={o.value}
            className="relative z-10 flex-1 cursor-pointer rounded-lg px-2 py-1.5 text-sm font-semibold whitespace-nowrap text-quaternary transition-colors outline-brand hover:text-secondary focus-visible:outline-2 data-checked:text-secondary"
          >
            {o.label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  );
}

function Dropdown({
  label,
  options,
  value,
  onChange,
  flash,
}: {
  label: string;
  options: readonly Option[];
  value: string;
  onChange: (value: string, source?: string) => void;
  flash?: React.ReactNode;
}) {
  return (
    <Select
      items={options.map((o) => ({ value: o.value, label: o.label }))}
      value={value}
      onValueChange={(v, details) => typeof v === "string" && onChange(v, details.source)}
    >
      <div className="relative flex flex-col gap-1.5 lg:col-span-2">
        {flash}
        <SelectLabel className="text-sm font-medium text-secondary">{label}</SelectLabel>
        <SelectTrigger className="flex cursor-pointer items-center justify-between rounded-lg bg-primary px-3.5 py-2.5 text-md font-medium text-primary shadow-xs ring-1 ring-primary ring-inset outline-none transition data-open:ring-2 data-open:ring-brand">
          <SelectValue />
        </SelectTrigger>
      </div>
      <SelectContent className="glass-strong z-50 min-w-(--anchor-width) rounded-xl p-1.5 text-md">
        {options.map((o) => (
          <SelectItem
            key={o.value}
            value={o.value}
            className="flex cursor-pointer items-center justify-between gap-4 rounded-lg px-2.5 py-2 font-medium text-primary data-highlighted:bg-primary_hover"
          >
            {o.label}
            <SelectItemIndicator className="text-fg-brand-primary">
              <Check className="size-4" />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
