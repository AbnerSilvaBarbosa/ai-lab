"use client";

import { ChevronRight, Database01 } from "@untitledui/icons";
import type { ChartOutput, KpiOutput, QueryOutput, TableOutput } from "@/core/tools/outputs";
import { ToolError } from "./card";
import { ChartCard } from "./chart-card";
import { DataTable } from "./data-table";
import { KpiCards } from "./kpi-cards";
import { ToolSkeleton } from "./tool-skeleton";

/**
 * Adaptador único: as duas bibliotecas (AI SDK e assistant-ui) convertem o
 * "pedaço de mensagem de ferramenta" delas para estas props e chamam este componente.
 * Assim o mesmo visual aparece nas duas versões e a comparação fica justa.
 */
export type ToolViewProps = {
  toolName: string;
  status: "loading" | "done" | "error";
  input?: unknown;
  output?: unknown;
  errorText?: string;
};

const LABELS: Record<string, string> = {
  runQuery: "Consultando o banco",
  showChart: "Montando gráfico",
  showKpis: "Calculando indicadores",
  showTable: "Montando tabela",
};

export function ToolView({ toolName, status, input, output, errorText }: ToolViewProps) {
  const label = LABELS[toolName] ?? toolName;
  const sql = (input as { sql?: string } | undefined)?.sql;

  if (status === "error") return <ToolError label={label} error={errorText} sql={sql} />;
  if (status === "loading" || output === undefined) return <ToolSkeleton toolName={toolName} input={input} />;

  switch (toolName) {
    case "showChart":
      return <ChartCard output={output as ChartOutput} />;
    case "showKpis":
      return <KpiCards output={output as KpiOutput} />;
    case "showTable":
      return <DataTable output={output as TableOutput} />;
    case "runQuery":
      return <QueryChip input={input as { objetivo?: string }} output={output as QueryOutput} />;
    default:
      return (
        <pre className="surface-inset overflow-x-auto rounded-xl p-3 text-xs text-secondary">
          {JSON.stringify(output, null, 2)}
        </pre>
      );
  }
}

/** runQuery é "pensamento" do modelo: mostramos discreto, com o SQL expansível. */
function QueryChip({ input, output }: { input?: { objetivo?: string }; output: QueryOutput }) {
  return (
    <details className="surface-inset group w-full overflow-hidden rounded-xl text-xs text-tertiary">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 transition hover:text-secondary">
        <Database01 className="size-3.5 shrink-0 text-brand-secondary" />
        <span className="truncate font-medium">{input?.objetivo ?? "Consulta exploratória"}</span>
        <span className="ml-auto shrink-0 text-quaternary tabular-nums">
          {output.rowCount} linhas · {output.elapsedMs} ms
        </span>
        <ChevronRight className="size-3.5 shrink-0 transition-transform group-open:rotate-90" />
      </summary>
      <pre className="overflow-x-auto border-t border-secondary/70 px-3 py-2.5 font-mono text-[11px] text-secondary">
        {output.sql}
      </pre>
    </details>
  );
}
