"use client";

import { useId } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import type { ChartOutput } from "@/core/tools/outputs";
import { formatValue, type ValueFormat } from "@/lib/format";
import { GenCard } from "./card";

// Paleta próxima da do Untitled UI: brand (roxo), azul-claro, rosa, verde, laranja, cinza.
const COLORS = ["#7F56D9", "#0BA5EC", "#EE46BC", "#17B26A", "#F79009", "#667085"];

export function ChartCard({ output }: { output: ChartOutput }) {
  const { title, description, chartType, xKey, series, stacked, valueFormat, sql, elapsedMs } = output;
  const data = output.data as Record<string, string | number>[];
  const gradientId = useId().replace(/:/g, "");
  const fmtShort = (v: unknown) => formatValue(v, valueFormat, true);

  const tooltip = <Tooltip content={(p) => <GlassTooltip {...p} format={valueFormat} />} cursor={{ fill: "currentColor", fillOpacity: 0.05 }} />;
  const axes = (
    <>
      <CartesianGrid vertical={false} stroke="currentColor" strokeOpacity={0.08} />
      <XAxis dataKey={xKey} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} minTickGap={20} tickMargin={10} />
      <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} width={72} tickFormatter={fmtShort} />
      {tooltip}
      {series.length > 1 && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />}
    </>
  );

  let chart: React.ReactElement;
  if (chartType === "pie") {
    const s = series[0];
    chart = (
      <PieChart>
        <Pie data={data} dataKey={s.key} nameKey={xKey} innerRadius="58%" outerRadius="88%" paddingAngle={2} cornerRadius={6} stroke="none">
          {data.map((_, i) => (
            <Cell key={i} fill={COLORS[i % COLORS.length]} />
          ))}
        </Pie>
        {tooltip}
        <Legend iconType="circle" iconSize={8} layout="vertical" align="right" verticalAlign="middle" wrapperStyle={{ fontSize: 12 }} />
      </PieChart>
    );
  } else if (chartType === "bar") {
    chart = (
      <BarChart data={data} barCategoryGap="22%">
        {axes}
        {series.map((s, i) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            name={s.label}
            fill={COLORS[i % COLORS.length]}
            stackId={stacked ? "a" : undefined}
            radius={stacked ? 0 : [6, 6, 0, 0]}
            maxBarSize={56}
          />
        ))}
      </BarChart>
    );
  } else if (chartType === "area") {
    chart = (
      <AreaChart data={data}>
        <defs>
          {series.map((s, i) => (
            <linearGradient key={s.key} id={`${gradientId}-${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={COLORS[i % COLORS.length]} stopOpacity={0.35} />
              <stop offset="100%" stopColor={COLORS[i % COLORS.length]} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        {axes}
        {series.map((s, i) => (
          <Area
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.label}
            stroke={COLORS[i % COLORS.length]}
            strokeWidth={2}
            fill={`url(#${gradientId}-${i})`}
            stackId={stacked ? "a" : undefined}
          />
        ))}
      </AreaChart>
    );
  } else {
    chart = (
      <LineChart data={data}>
        {axes}
        {series.map((s, i) => (
          <Line
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.label}
            stroke={COLORS[i % COLORS.length]}
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 5, strokeWidth: 2, stroke: "white" }}
          />
        ))}
      </LineChart>
    );
  }

  return (
    <GenCard title={title} description={description} sql={sql} meta={`${data.length} linhas · ${elapsedMs} ms`}>
      <div className="h-80 w-full text-quaternary">
        <ResponsiveContainer width="100%" height="100%">
          {chart}
        </ResponsiveContainer>
      </div>
    </GenCard>
  );
}

function GlassTooltip({ active, payload, label, format }: TooltipContentProps & { format: ValueFormat }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-strong min-w-36 rounded-xl px-3 py-2.5 text-xs">
      {label !== undefined && <p className="mb-1.5 font-semibold text-primary">{String(label)}</p>}
      {payload.map((p) => (
        <div key={String(p.dataKey ?? p.name)} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-tertiary">
            <span className="size-2 rounded-full" style={{ background: p.color ?? p.payload?.fill }} />
            {p.name}
          </span>
          <span className="font-semibold text-primary tabular-nums">{formatValue(p.value, format)}</span>
        </div>
      ))}
    </div>
  );
}
