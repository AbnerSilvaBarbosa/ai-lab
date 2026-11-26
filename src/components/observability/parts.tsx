"use client";

import { AlertCircle, Monitor01, Server01 } from "@untitledui/icons";
import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import { Badge } from "@/components/base/badges/badges";
import type { ModelPrice, ObsByModel, ObsByTool, ObsOverview, RunRecord } from "@/core/observability/types";
import { cx } from "@/utils/cx";
import { SCENARIO_LABEL, estimateCost, fmtInt, fmtMs, fmtTime, fmtTokens, fmtUsd, priceName, shortModel } from "./fmt";

/* ------------------------------------------------------------------ Cartão */

export function Panel({ title, meta, children, className }: { title: string; meta?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("surface flex min-w-0 flex-col overflow-hidden rounded-2xl", className)}>
      <header className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
        <h2 className="text-md font-semibold text-primary">{title}</h2>
        {meta && <div className="text-xs text-quaternary">{meta}</div>}
      </header>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ KPIs */

function Tile({ label, value, hint, accent }: { label: string; value: string; hint?: ReactNode; accent?: boolean }) {
  return (
    <div className={cx("surface min-w-0 rounded-2xl px-4 py-3.5", accent && "ring-1 ring-brand-secondary/40")}>
      <p className="truncate text-sm font-medium text-tertiary">{label}</p>
      <p title={value} className="mt-1 truncate text-display-xs font-semibold tracking-tight text-primary tabular-nums">
        {value}
      </p>
      {hint && <div className="mt-0.5 truncate text-xs text-quaternary tabular-nums">{hint}</div>}
    </div>
  );
}

export function Kpis({ data, price }: { data: ObsOverview; price?: ModelPrice }) {
  const s = data.summary;
  const estimate = estimateCost(s, price);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      <Tile label="Execuções" value={fmtInt(s.runs)} hint={`${fmtInt(s.chats)} conversas · ${fmtInt(s.errors)} erros`} />
      <Tile
        label="Tokens"
        value={fmtTokens(s.total_tokens)}
        hint={`${fmtTokens(s.input_tokens)} entrada · ${fmtTokens(s.output_tokens)} saída`}
      />
      <Tile
        label="Custo real"
        value={fmtUsd(s.cost_usd)}
        hint={s.cost_usd === 0 && s.runs > 0 ? "modelos gratuitos" : "informado pelo OpenRouter"}
      />
      <Tile
        accent
        label="Se fosse um modelo pago"
        value={fmtUsd(estimate)}
        hint={price ? `no ${priceName(price)}` : "carregando preços…"}
      />
      <Tile label="Duração (p50)" value={fmtMs(s.p50_ms)} hint={`p95 ${fmtMs(s.p95_ms)}`} />
      <Tile label="Até o 1º token" value={fmtMs(s.avg_ttft_ms)} hint={`média · ${fmtInt(s.tool_calls)} ferramentas`} />
    </div>
  );
}

/* ------------------------------------------------------------------ Tokens no tempo */

const BUCKET_LABEL: Record<ObsOverview["range"], string> = { "1h": "por minuto", "24h": "por hora", "7d": "a cada 6 horas", all: "por dia" };
const IN_COLOR = "#7F56D9";
const OUT_COLOR = "#0BA5EC";

/** Preenche os intervalos sem chamadas com zero, para o eixo do tempo não "pular". */
function fillSeries(data: ObsOverview) {
  const { series, bucketMs, range } = data;
  const now = Date.now();
  const span = { "1h": 3600e3, "24h": 86400e3, "7d": 7 * 86400e3, all: 0 }[range];
  const first = range === "all" ? (series[0]?.ts ?? now) : Math.floor((now - span) / bucketMs) * bucketMs + bucketMs;
  const byTs = new Map(series.map((p) => [p.ts, p]));
  const out = [];
  for (let ts = first; ts <= now; ts += bucketMs) {
    const p = byTs.get(ts);
    out.push({ ts, entrada: p?.input_tokens ?? 0, saida: p?.output_tokens ?? 0, runs: p?.runs ?? 0 });
  }
  return out;
}

function tickLabel(ts: number, range: ObsOverview["range"]) {
  const d = new Date(ts);
  if (range === "1h" || range === "24h") return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (range === "7d") return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} ${d.getHours()}h`;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

export function TokensChart({ data }: { data: ObsOverview }) {
  const points = fillSeries(data);
  return (
    <Panel title="Tokens no tempo" meta={BUCKET_LABEL[data.range]} className="lg:col-span-3">
      <div className="h-64 w-full px-2 pb-3 text-quaternary">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={points} barCategoryGap="18%">
            <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
            <XAxis
              dataKey="ts"
              tickFormatter={(v) => tickLabel(v, data.range)}
              tick={{ fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              minTickGap={28}
              tickMargin={8}
            />
            <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={56} tickFormatter={(v) => fmtTokens(v)} />
            <Tooltip content={(p) => <ChartTip {...p} range={data.range} />} cursor={{ fill: "currentColor", fillOpacity: 0.05 }} />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 4 }} />
            <Bar dataKey="entrada" name="Entrada" stackId="t" fill={IN_COLOR} maxBarSize={28} />
            <Bar dataKey="saida" name="Saída" stackId="t" fill={OUT_COLOR} radius={[4, 4, 0, 0]} maxBarSize={28} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

function ChartTip({ active, payload, label, range }: TooltipContentProps & { range: ObsOverview["range"] }) {
  if (!active || !payload?.length) return null;
  const runs = (payload[0]?.payload as { runs?: number })?.runs ?? 0;
  return (
    <div className="glass-strong min-w-40 rounded-xl px-3 py-2.5 text-xs">
      <p className="mb-1.5 font-semibold text-primary">{tickLabel(Number(label), range)}</p>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-tertiary">
            <span className="size-2 rounded-full" style={{ background: p.color }} />
            {p.name}
          </span>
          <span className="font-medium text-primary tabular-nums">{fmtInt(Number(p.value))}</span>
        </div>
      ))}
      <p className="mt-1.5 border-t border-secondary/70 pt-1.5 text-quaternary">{fmtInt(runs)} execuções</p>
    </div>
  );
}

/* ------------------------------------------------------------------ Tabelas pequenas */

const th = "px-3 py-2 text-left text-xs font-semibold whitespace-nowrap text-quaternary first:pl-5 last:pr-5 [&:not(:first-child)]:text-right";
const td = "px-3 py-2.5 text-sm whitespace-nowrap tabular-nums first:pl-5 last:pr-5 [&:not(:first-child)]:text-right";

export function ModelTable({ rows }: { rows: ObsByModel[] }) {
  return (
    <Panel title="Por modelo" className="lg:col-span-2">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-secondary_alt/60">
            <tr>
              <th className={th}>Modelo</th>
              <th className={th}>Runs</th>
              <th className={th}>Tokens</th>
              <th className={th}>p50</th>
              <th className={th}>tok/s</th>
              <th className={th}>Custo</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.model} className="border-t border-secondary/70">
                <td className={cx(td, "max-w-48 truncate font-medium text-primary")} title={m.model}>
                  {shortModel(m.model)}
                </td>
                <td className={cx(td, "text-secondary")}>{fmtInt(m.runs)}</td>
                <td className={cx(td, "text-secondary")}>{fmtTokens(m.input_tokens + m.output_tokens)}</td>
                <td className={cx(td, "text-secondary")}>{fmtMs(m.p50_ms)}</td>
                <td className={cx(td, "text-secondary")}>{m.avg_tps ?? "—"}</td>
                <td className={cx(td, "text-secondary")}>{fmtUsd(m.cost_usd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export function ToolTable({ rows }: { rows: ObsByTool[] }) {
  return (
    <Panel title="Ferramentas" meta="servidor = executa no backend · navegador = o front executa">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-secondary_alt/60">
            <tr>
              <th className={th}>Ferramenta</th>
              <th className={th}>Onde</th>
              <th className={th}>Chamadas</th>
              <th className={th}>Erros</th>
              <th className={th}>Média</th>
              <th className={th}>p95</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const client = t.client === t.calls;
              return (
                <tr key={t.tool_name} className="border-t border-secondary/70">
                  <td className={cx(td, "font-mono text-[13px] font-medium text-primary")}>{t.tool_name}</td>
                  <td className={cx(td, "text-tertiary")}>
                    <span className="inline-flex items-center gap-1.5">
                      {client ? <Monitor01 className="size-3.5" /> : <Server01 className="size-3.5" />}
                      {client ? "navegador" : "servidor"}
                    </span>
                  </td>
                  <td className={cx(td, "text-secondary")}>{fmtInt(t.calls)}</td>
                  <td className={cx(td, t.errors ? "font-semibold text-error-primary" : "text-secondary")}>{fmtInt(t.errors)}</td>
                  <td className={cx(td, "text-secondary")}>{client ? "—" : fmtMs(t.avg_ms)}</td>
                  <td className={cx(td, "text-secondary")}>{client ? "—" : fmtMs(t.p95_ms)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ Runs */

export function StatusDot({ status }: { status: string }) {
  const map: Record<string, [string, string]> = {
    ok: ["bg-success-solid", "concluído"],
    error: ["bg-error-solid", "erro"],
    aborted: ["bg-warning-solid", "cancelado"],
  };
  const [color, label] = map[status] ?? ["bg-quaternary", status];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-tertiary">
      <span className={cx("size-2 rounded-full", color)} />
      {label}
    </span>
  );
}

export function ToolChips({ tools, max = 3 }: { tools: string[]; max?: number }) {
  if (!tools.length) return <span className="text-quaternary">—</span>;
  const counts = [...tools.reduce((m, t) => m.set(t, (m.get(t) ?? 0) + 1), new Map<string, number>())];
  return (
    <span className="flex flex-wrap gap-1">
      {counts.slice(0, max).map(([t, c]) => (
        <Badge key={t} type="modern" color="gray" size="sm" className="font-mono">
          {t}
          {c > 1 && <span className="ml-1 text-quaternary">×{c}</span>}
        </Badge>
      ))}
      {counts.length > max && <span className="text-xs text-quaternary">+{counts.length - max}</span>}
    </span>
  );
}

export function RunsTable({ runs, onOpen, selected }: { runs: RunRecord[]; onOpen: (r: RunRecord) => void; selected?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[960px]">
        <thead className="bg-secondary_alt/60">
          <tr>
            {["Quando", "Experimento", "Pedido", "Modelo", "Passos", "Ferramentas", "Tokens", "Duração", "Custo", "Status"].map((h, i) => (
              <th key={h} className={cx("px-4 py-2 text-xs font-semibold text-quaternary", i >= 6 && i <= 8 ? "text-right" : "text-left")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr
              key={r.call_id}
              tabIndex={0}
              aria-selected={r.call_id === selected}
              onClick={() => onOpen(r)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen(r))}
              className="cursor-pointer border-t border-secondary/70 text-sm outline-brand transition-colors duration-100 hover:bg-primary_hover focus-visible:outline-2 focus-visible:-outline-offset-2 aria-selected:bg-brand-primary_alt/50"
            >
              <td className="px-4 py-2.5 whitespace-nowrap text-tertiary tabular-nums">{fmtTime(r.started_at)}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">
                <span className="font-medium text-secondary">{SCENARIO_LABEL[r.scenario] ?? r.scenario}</span>
                {r.source === "sandbox" && <span className="ml-1.5 text-xs font-medium text-brand-secondary">sandbox</span>}
                {r.kind === "tool-result" && <span className="ml-1.5 text-xs text-quaternary">continuação</span>}
                {r.prompt_version != null && (
                  <span className="ml-1.5 font-mono text-xs text-quaternary">
                    {r.prompt_store && r.prompt_store !== "clickhouse" ? `${r.prompt_store} ` : ""}
                    {r.prompt_version === 0 ? "rascunho" : `v${r.prompt_version}`}
                  </span>
                )}
              </td>
              <td className="max-w-56 truncate px-4 py-2.5 text-primary" title={r.prompt}>
                {r.prompt || <span className="text-quaternary">—</span>}
              </td>
              <td className="max-w-40 truncate px-4 py-2.5 text-tertiary" title={r.model}>
                {shortModel(r.model)}
              </td>
              <td className="px-4 py-2.5 text-secondary tabular-nums">{r.steps}</td>
              <td className="px-4 py-2.5">
                <ToolChips tools={r.tools} max={2} />
              </td>
              <td className="px-4 py-2.5 text-right whitespace-nowrap text-secondary tabular-nums">
                {fmtTokens(r.input_tokens)} <span className="text-quaternary">→</span> {fmtTokens(r.output_tokens)}
              </td>
              <td className="px-4 py-2.5 text-right whitespace-nowrap text-secondary tabular-nums">{fmtMs(r.duration_ms)}</td>
              <td className="px-4 py-2.5 text-right whitespace-nowrap text-secondary tabular-nums">{fmtUsd(r.cost_usd)}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">
                <StatusDot status={r.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ErrorCard({ message }: { message: string }) {
  return (
    <div className="surface flex gap-3 rounded-2xl p-5 text-sm">
      <AlertCircle className="mt-0.5 size-5 shrink-0 text-error-primary" />
      <div>
        <p className="font-semibold text-primary">Não consegui ler a observabilidade</p>
        <p className="mt-1 text-tertiary">
          Confira se o ClickHouse está de pé (<code className="font-mono">docker compose up -d</code>) e se as tabelas existem (
          <code className="font-mono">clickhouse/init/04-observabilidade.sql</code>).
        </p>
        <p className="mt-2 font-mono text-xs break-words text-error-primary">{message}</p>
      </div>
    </div>
  );
}
