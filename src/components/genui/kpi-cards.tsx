import type { KpiOutput } from "@/core/tools/outputs";
import { formatValue } from "@/lib/format";
import { GenCard } from "./card";

export function KpiCards({ output }: { output: KpiOutput }) {
  const values = output.values as Record<string, unknown>;
  return (
    <GenCard
      title={output.title}
      sql={output.sql}
      meta={`${output.elapsedMs} ms`}
    >
      {/* auto-fit: cada tile tem largura para o valor inteiro numa linha (nada de "R$ 37.038.71 / 5,33"). */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-3">
        {output.items.map((item) => {
          const value = formatValue(values[item.key], item.format);
          return (
            <div
              key={item.key}
              className="surface-inset min-w-0 rounded-xl px-4 py-3.5"
            >
              <p className="text-sm font-medium text-tertiary">{item.label}</p>
              <p
                title={value}
                className="mt-1.5 truncate text-xl font-semibold tracking-tight text-primary tabular-nums"
              >
                {value}
              </p>
              {item.hint && (
                <p className="mt-1 text-xs text-quaternary">{item.hint}</p>
              )}
            </div>
          );
        })}
      </div>
    </GenCard>
  );
}
