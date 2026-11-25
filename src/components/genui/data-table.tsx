import type { TableOutput } from "@/core/tools/outputs";
import { formatValue } from "@/lib/format";
import { cx } from "@/utils/cx";
import { GenCard } from "./card";

export function DataTable({ output }: { output: TableOutput }) {
  const rows = output.rows as Record<string, unknown>[];
  return (
    <GenCard
      title={output.title}
      description={output.description}
      sql={output.sql}
      meta={`${rows.length} linhas · ${output.elapsedMs} ms`}
    >
      <div className="-mx-5 -my-4 max-h-96 overflow-auto">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 z-10 bg-secondary_alt/80 backdrop-blur">
            <tr className="border-b border-secondary">
              {output.columns.map((c) => (
                <th
                  key={c.key}
                  className={cx("px-5 py-2.5 text-xs font-semibold text-quaternary", c.format !== "text" && "text-right")}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-secondary/70">
            {rows.map((row, i) => (
              <tr key={i} className="transition-colors hover:bg-primary_hover/50">
                {output.columns.map((c, ci) => (
                  <td
                    key={c.key}
                    className={cx(
                      "px-5 py-3",
                      c.format === "text" ? "text-tertiary" : "text-right text-tertiary tabular-nums",
                      ci === 0 && "font-medium text-primary",
                    )}
                  >
                    {formatValue(row[c.key], c.format)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </GenCard>
  );
}
