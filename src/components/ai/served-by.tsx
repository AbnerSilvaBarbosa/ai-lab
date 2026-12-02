import { Route } from "@untitledui/icons";
import { MODELS } from "@/core/models";
import { cx } from "@/utils/cx";

/** O que o engine manda nos metadados da resposta (ver `messageMetadata` em src/engines/ai-sdk). */
export type ServedMeta = { model?: string; servedModel?: string; servedProvider?: string; fallback?: boolean };

const label = (id?: string) =>
  MODELS.find((m) => m.id === id)?.label.replace(/\s*\((free|free, padrão)\)$/, "") ?? id?.split("/").pop()?.replace(/:free$/, "") ?? "?";

/**
 * Aviso de fallback: aparece só quando outro modelo respondeu no lugar do pedido.
 * Com `always`, mostra também quem atendeu quando não houve troca (o sandbox de prompts usa).
 */
export function ServedBy({ meta, always, className }: { meta?: ServedMeta | null; always?: boolean; className?: string }) {
  if (!meta?.servedModel || (!meta.fallback && !always)) return null;
  const provider = meta.servedProvider ? ` · ${meta.servedProvider}` : "";
  return (
    <p
      className={cx("flex items-center gap-1.5 text-xs", meta.fallback ? "text-warning-primary" : "text-quaternary", className)}
      title={meta.fallback ? "O OpenRouter tentou o modelo pedido e passou para o próximo da lista (models: [...])." : undefined}
    >
      {meta.fallback && <Route className="size-3.5 shrink-0" />}
      {meta.fallback ? (
        <span>
          Fallback: {label(meta.model)} não respondeu; quem respondeu foi <strong className="font-semibold">{label(meta.servedModel)}</strong>
          {provider}
        </span>
      ) : (
        <span>
          {label(meta.servedModel)}
          {provider}
        </span>
      )}
    </p>
  );
}
