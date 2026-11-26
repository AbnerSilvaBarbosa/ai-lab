import { AlertCircle, Code02 } from "@untitledui/icons";
import type { ReactNode } from "react";
import { FeaturedIcon } from "@/components/foundations/featured-icon/featured-icon";

/** Moldura comum dos componentes gerados: título, conteúdo e o SQL que gerou os dados. */
export function GenCard({
  title,
  description,
  sql,
  meta,
  children,
}: {
  title?: string;
  description?: string;
  sql?: string;
  meta?: string;
  children: ReactNode;
}) {
  return (
    <section className="surface animate-materialize w-full overflow-hidden rounded-2xl">
      {(title || description) && (
        <header className="px-5 pt-4">
          {title && <h3 className="text-md font-semibold text-primary">{title}</h3>}
          {description && <p className="mt-0.5 text-sm text-tertiary">{description}</p>}
        </header>
      )}
      <div className="p-5 pt-4">{children}</div>
      {sql && (
        <details className="group border-t border-secondary/70 text-xs">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-2.5 text-tertiary transition hover:text-secondary">
            <span className="flex items-center gap-1.5 font-medium">
              <Code02 className="size-3.5" />
              Ver SQL
            </span>
            {meta && <span className="tabular-nums text-quaternary">{meta}</span>}
          </summary>
          <pre className="overflow-x-auto bg-secondary_alt/60 px-5 py-3 font-mono text-[11px] leading-relaxed text-secondary">
            {sql}
          </pre>
        </details>
      )}
    </section>
  );
}

export function ToolError({ label, error, sql }: { label: string; error?: string; sql?: string }) {
  return (
    <div className="surface animate-materialize flex w-full gap-3 rounded-2xl p-4 text-sm">
      <FeaturedIcon icon={AlertCircle} color="error" theme="light" size="sm" />
      <div className="min-w-0">
        <p className="font-semibold text-primary">{label} falhou</p>
        <p className="text-xs text-tertiary">O modelo recebe o erro e pode corrigir e tentar de novo.</p>
        {error && <p className="mt-2 font-mono text-xs break-words text-error-primary">{error}</p>}
        {sql && <pre className="mt-2 overflow-x-auto font-mono text-[11px] text-quaternary">{sql}</pre>}
      </div>
    </div>
  );
}
