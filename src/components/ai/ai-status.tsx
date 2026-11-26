"use client";

import { ThinkingOrb, type OrbSize, type OrbState } from "@/components/ui/thinking-orbs";
import { cx } from "@/utils/cx";

/** Roxo da marca (Untitled brand-600). O orb mantém o sombreamento 3D sobre a tinta. */
export const ORB_COLOR = "#7F56D9";

/**
 * Cada tipo de trabalho tem a sua animação, e o texto diz o trabalho real
 * ("Consultando o ClickHouse", não "Carregando…"), como recomendam NN/g e Cloudscape.
 */
export const ACTIVITY: Record<string, { orb: OrbState; label: string }> = {
  thinking: { orb: "working", label: "Lendo o seu pedido" },
  analyzing: { orb: "breathing", label: "Analisando os resultados" },
  writing: { orb: "composing", label: "Escrevendo a resposta" },
  runQuery: { orb: "searching", label: "Consultando o ClickHouse" },
  showChart: { orb: "shaping", label: "Montando o gráfico" },
  showKpis: { orb: "solving", label: "Calculando os indicadores" },
  showTable: { orb: "weaving", label: "Montando a tabela" },
  snapshot: { orb: "searching", label: "Lendo o painel" },
  query: { orb: "searching", label: "Procurando opções no painel" },
  act: { orb: "connecting", label: "Ajustando o painel" },
};

export function activityOf(key: string) {
  return ACTIVITY[key] ?? { orb: "working" as OrbState, label: "Trabalhando" };
}

export function Orb({ state, size = 20, className }: { state: OrbState; size?: OrbSize; className?: string }) {
  return (
    <span aria-hidden className={cx("inline-grid shrink-0 place-items-center", className)}>
      <ThinkingOrb state={state} size={size} color={ORB_COLOR} />
    </span>
  );
}

/**
 * Linha de status: orb + texto com brilho passando + detalhe opcional (ex.: o objetivo da consulta).
 * `role="status"`: leitores de tela anunciam a mudança sem interromper.
 */
export function AiStatus({
  activity,
  label,
  detail,
  orb = true,
  className,
}: {
  activity: string;
  label?: string;
  detail?: string;
  /** false quando o orb já está ao lado (ex.: no avatar), para não repetir. */
  orb?: boolean;
  className?: string;
}) {
  const a = activityOf(activity);
  return (
    <div role="status" aria-live="polite" className={cx("flex min-w-0 items-center gap-2.5 text-sm", className)}>
      {orb && <Orb state={a.orb} />}
      <span className="text-shimmer shrink-0 font-medium">{label ?? a.label}…</span>
      {detail && <span className="truncate text-quaternary">{detail}</span>}
    </div>
  );
}
