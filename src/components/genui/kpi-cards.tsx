import type { KpiOutput } from "@/core/tools/outputs";
import { formatValue } from "@/lib/format";
import { GenCard } from "./card";

export function KpiCards({ output }: { output: KpiOutput }) {
  const values = output.values as Record<string, unknown>;
  return (
    <GenCard title={output.title} sql={output.sql} meta={`${output.elapsedMs} ms`}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {output.items.map((item) => (
          <div key={item.key} className="surface-inset rounded-xl px-4 py-3.5">
            <p className="text-sm font-medium text-tertiary">{item.label}</p>
            <p className="mt-1.5 text-xl font-semibold tracking-tight break-words text-primary tabular-nums">
              {formatValue(values[item.key], item.format)}
            </p>
            {item.hint && <p className="mt-1 text-xs text-quaternary">{item.hint}</p>}
          </div>
        ))}
      </div>
    </GenCard>
  );
}
