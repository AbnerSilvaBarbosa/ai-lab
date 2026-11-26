"use client";

import { Check, Cloud01, Copy01, Database01, Key01, LinkExternal01, Server01 } from "@untitledui/icons";
import { useEffect, useState } from "react";
import { PROMPT_STORES, type PromptStoreId, type PromptStoreInfo } from "@/core/prompts/catalog";
import { updateSettings, useSettings } from "@/lib/settings-store";
import { cx } from "@/utils/cx";

/*
 * "Onde o prompt mora": troca o registro de prompts (como o seletor de engine).
 * A escolha vale para esta tela E para o chat (vai no corpo de cada pedido).
 */

type Status = Record<string, { implemented: boolean; missing: string[] }>;

const WHERE_ICON = { "banco próprio": Database01, "local (Docker)": Server01, nuvem: Cloud01 } as const;

export function StorePicker() {
  const { promptStore } = useSettings();
  const [status, setStatus] = useState<Status>();

  useEffect(() => {
    fetch("/api/prompts/stores", { cache: "no-store" })
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => {});
  }, []);

  return (
    <section className="surface rounded-2xl px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-md font-semibold text-primary">Onde o prompt mora</h2>
        <p className="text-xs text-quaternary">vale para esta tela e para o chat (assistant-ui e ui-sdk)</p>
      </div>
      <div role="radiogroup" aria-label="Registro de prompts" className="mt-3 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {PROMPT_STORES.map((s) => {
          const st = status?.[s.id];
          const active = s.id === promptStore;
          const Icon = WHERE_ICON[s.where];
          const ready = st?.implemented && st.missing.length === 0;
          return (
            <div
              key={s.id}
              className={cx(
                "flex flex-col rounded-xl p-3.5 transition-colors",
                active ? "bg-brand-primary_alt ring-2 ring-brand-secondary/50" : "surface-inset",
              )}
            >
              <button
                role="radio"
                aria-checked={active}
                disabled={!st?.implemented}
                onClick={() => updateSettings({ promptStore: s.id as PromptStoreId })}
                className="text-left outline-brand focus-visible:outline-2 focus-visible:outline-offset-4 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="flex items-center gap-2">
                  <span
                    className={cx(
                      "grid size-4 shrink-0 place-items-center rounded-full ring-1 ring-inset",
                      active ? "bg-brand-solid ring-brand-solid" : "ring-primary",
                    )}
                  >
                    {active && <span className="size-1.5 rounded-full bg-white" />}
                  </span>
                  <span className="text-sm font-semibold text-primary">{s.label}</span>
                  <span className="ml-auto inline-flex items-center gap-1 text-xs text-quaternary">
                    <Icon className="size-3.5" />
                    {s.where}
                  </span>
                </span>
                <span className="mt-1.5 block text-xs leading-relaxed text-tertiary">{s.blurb}</span>
              </button>
              {s.access && <Access access={s.access} />}
              <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-2.5 text-xs">
                {!status ? (
                  <span className="text-quaternary">verificando…</span>
                ) : !st?.implemented ? (
                  <span className="text-quaternary">em breve</span>
                ) : ready ? (
                  <span className="inline-flex items-center gap-1.5 text-success-primary">
                    <span className="size-1.5 rounded-full bg-success-solid" />
                    configurado
                  </span>
                ) : (
                  <span className="text-warning-primary" title={`Falta no .env.local: ${st.missing.join(", ")}`}>
                    falta {st.missing.join(", ")}
                  </span>
                )}
                {s.consoleUrl && (
                  <a
                    href={s.consoleUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-auto inline-flex items-center gap-1 font-semibold text-brand-secondary hover:underline"
                  >
                    abrir
                    <LinkExternal01 className="size-3" />
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Como entrar na ferramenta (credenciais locais de desenvolvimento + atalhos). */
function Access({ access }: { access: NonNullable<PromptStoreInfo["access"]> }) {
  return (
    <div className="mt-3 rounded-lg bg-primary/70 px-3 py-2.5 ring-1 ring-secondary ring-inset">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-secondary">
        <Key01 className="size-3.5 text-brand-secondary" />
        Como entrar
      </p>
      <dl className="mt-1.5 space-y-1 text-xs">
        {access.fields.map((f) => (
          <div key={f.label} className="flex items-center gap-2">
            <dt className="w-14 shrink-0 text-quaternary">{f.label}</dt>
            <dd className="min-w-0 flex-1 truncate font-mono text-primary" title={f.value}>
              {f.value}
            </dd>
            <CopyButton value={f.value} label={f.label} />
          </div>
        ))}
      </dl>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {access.links.map((l) => (
          <a
            key={l.href}
            href={l.href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-brand-secondary hover:underline"
          >
            {l.label}
            <LinkExternal01 className="size-3" />
          </a>
        ))}
      </div>
      {access.hint && <p className="mt-1.5 text-[11px] leading-snug text-quaternary">{access.hint}</p>}
    </div>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copiar ${label.toLowerCase()}`}
      onClick={() => {
        navigator.clipboard?.writeText(value).then(
          () => {
            setDone(true);
            setTimeout(() => setDone(false), 1200);
          },
          () => {},
        );
      }}
      className="grid size-6 shrink-0 place-items-center rounded-md text-quaternary outline-brand transition-colors hover:bg-primary_hover hover:text-secondary focus-visible:outline-2"
    >
      {done ? <Check className="size-3.5 text-success-primary" /> : <Copy01 className="size-3.5" />}
    </button>
  );
}
