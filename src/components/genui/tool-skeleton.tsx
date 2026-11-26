"use client";

import { AiStatus } from "@/components/ai/ai-status";
import { cx } from "@/utils/cx";

/*
 * Carregando de uma ferramenta, com a FORMA do resultado (skeleton screen, NN/g):
 * o gráfico vira eixos + barras/linha, os KPIs viram tiles, a tabela vira linhas.
 * A entrada da ferramenta chega em streaming antes do resultado, então já dá para
 * mostrar o título, o tipo de gráfico e o nome de cada KPI enquanto o SQL roda.
 */
type Input = {
  objetivo?: string;
  title?: string;
  description?: string;
  chartType?: string;
  items?: { label?: string }[];
  columns?: { label?: string }[];
};

export function ToolSkeleton({ toolName, input }: { toolName: string; input?: unknown }) {
  const i = (input ?? {}) as Input;

  if (toolName === "runQuery" || !["showChart", "showKpis", "showTable"].includes(toolName)) {
    return (
      <div className="surface-inset animate-rise w-full rounded-xl px-3.5 py-2.5">
        <AiStatus activity={toolName} detail={i.objetivo} />
      </div>
    );
  }

  return (
    <section aria-busy className="surface animate-rise w-full overflow-hidden rounded-2xl">
      <header className="flex items-start justify-between gap-4 px-5 pt-4">
        <div className="min-w-0 flex-1">
          {i.title ? (
            <h3 className="truncate text-md font-semibold text-primary">{i.title}</h3>
          ) : (
            <div className="skeleton h-5 w-48" />
          )}
          {i.description ? (
            <p className="mt-0.5 truncate text-sm text-tertiary">{i.description}</p>
          ) : (
            !i.title && <div className="skeleton mt-2 h-3.5 w-64 max-w-full" />
          )}
        </div>
        <AiStatus activity={toolName} className="text-xs" />
      </header>
      <div className="p-5 pt-4">
        {toolName === "showChart" && <ChartShape type={i.chartType} />}
        {toolName === "showKpis" && <KpiShape labels={(i.items ?? []).map((x) => x.label)} />}
        {toolName === "showTable" && <TableShape labels={(i.columns ?? []).map((c) => c.label)} />}
      </div>
    </section>
  );
}

const BARS = [46, 72, 58, 88, 64, 94, 70, 52, 80, 61, 75, 90];

function ChartShape({ type }: { type?: string }) {
  return (
    <div className="relative h-80 w-full">
      {/* linhas de grade */}
      <div className="absolute inset-0 flex flex-col justify-between pb-6 pl-12">
        {[0, 1, 2, 3, 4].map((k) => (
          <div key={k} className="border-t border-dashed border-secondary" />
        ))}
      </div>
      <div className="absolute top-0 bottom-6 left-0 flex w-10 flex-col justify-between">
        {[0, 1, 2, 3, 4].map((k) => (
          <div key={k} className="skeleton h-2.5 w-9" />
        ))}
      </div>
      <div className="absolute inset-0 bottom-6 left-12">
        {type === "pie" ? (
          <div className="grid h-full place-items-center">
            <div className="skeleton size-56 rounded-full!" />
          </div>
        ) : type === "line" || type === "area" ? (
          <svg viewBox="0 0 300 100" preserveAspectRatio="none" className="size-full">
            <path
              d="M0,82 C25,78 40,70 60,72 S100,55 120,58 S160,40 180,44 S220,22 240,30 S280,12 300,16"
              fill="none"
              stroke="var(--color-bg-quaternary)"
              strokeWidth="3"
              vectorEffect="non-scaling-stroke"
              className="animate-pulse"
            />
          </svg>
        ) : (
          <div className="flex h-full items-end gap-[3%] px-2">
            {BARS.map((h, k) => (
              <div key={k} className="skeleton flex-1 rounded-b-none!" style={{ height: `${h}%` }} />
            ))}
          </div>
        )}
      </div>
      <div className="absolute right-0 bottom-0 left-12 flex justify-between px-2">
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <div key={k} className="skeleton h-2.5 w-10" />
        ))}
      </div>
    </div>
  );
}

function KpiShape({ labels }: { labels: (string | undefined)[] }) {
  const tiles = labels.length ? labels : [undefined, undefined, undefined];
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3">
      {tiles.map((label, k) => (
        <div key={k} className="surface-inset rounded-xl px-4 py-3.5">
          {label ? (
            <p className="truncate text-sm font-medium text-tertiary">{label}</p>
          ) : (
            <div className="skeleton h-3.5 w-24" />
          )}
          <div className="skeleton mt-2.5 h-6 w-32" />
        </div>
      ))}
    </div>
  );
}

function TableShape({ labels }: { labels: (string | undefined)[] }) {
  const cols = labels.length ? labels : [undefined, undefined, undefined];
  return (
    <div className="-mx-5 -my-4">
      <div className="flex gap-4 bg-secondary_alt/80 px-5 py-2.5">
        {cols.map((label, k) => (
          <div key={k} className={cx("flex-1", k > 0 && "flex justify-end")}>
            {label ? (
              <span className="text-xs font-semibold text-quaternary">{label}</span>
            ) : (
              <div className="skeleton h-3 w-16" />
            )}
          </div>
        ))}
      </div>
      {[0, 1, 2, 3, 4].map((r) => (
        <div key={r} className="flex gap-4 border-t border-secondary/70 px-5 py-3.5">
          {cols.map((_, k) => (
            <div key={k} className={cx("flex-1", k > 0 && "flex justify-end")}>
              <div className="skeleton h-3.5" style={{ width: `${k === 0 ? 55 + ((r * 13) % 35) : 40 + ((r * 7) % 30)}%` }} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
