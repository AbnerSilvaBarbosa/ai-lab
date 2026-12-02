"use client";

import { useEffect, useMemo, useState } from "react";
import { Segmented } from "@/components/decisions/race";
import { fmtMs } from "@/components/observability/fmt";
import type { CreditInfo, ProviderEndpoint } from "@/core/routing/types";
import { cx } from "@/utils/cx";

export type BoardData = { model: string; name: string; endpoints: ProviderEndpoint[]; credits: CreditInfo | null };

type SortKey = "price" | "throughput" | "latency";

const num = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const money = (v: number) => (v === 0 ? "grátis" : `$${num.format(v)}`);

/** Preço "de verdade" para ordenar: uma conversa típica gasta ~3 tokens de entrada para cada 1 de saída. */
const blended = (e: ProviderEndpoint) => (3 * e.inPerM + e.outPerM) / 4;

export function useBoard(model: string) {
  const [tick, setTick] = useState(0);
  const key = `${model}#${tick}`;
  // Guarda a resposta junto da chave que a pediu: "carregando" é só a chave atual ainda sem resposta.
  const [state, setState] = useState<{ key: string; data?: BoardData; error?: string }>();

  useEffect(() => {
    let alive = true;
    fetch(`/api/routing?model=${encodeURIComponent(model)}`)
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? r.statusText);
        return json as BoardData;
      })
      .then((data) => alive && setState({ key, data }))
      .catch((e) => alive && setState({ key, error: String(e.message ?? e) }));
    return () => {
      alive = false;
    };
  }, [model, key]);

  const loading = state?.key !== key;
  return {
    // Enquanto troca de modelo, mantém a tabela anterior (apagada) em vez de piscar vazia.
    data: state?.data ?? null,
    error: loading ? undefined : state?.error,
    loading,
    refresh: () => setTick((t) => t + 1),
  };
}

/**
 * Tabela dos provedores de um modelo. É exatamente a informação que o OpenRouter usa para rotear:
 * trocar a ordenação aqui mostra quem viria primeiro com `provider.sort`.
 */
export function ProviderBoard({
  data,
  loading,
  error,
  served,
}: {
  data: BoardData | null;
  loading: boolean;
  error?: string;
  /** provedor -> estratégias que caíram nele na última corrida */
  served: Record<string, string[]>;
}) {
  const [sort, setSort] = useState<SortKey>("price");

  const rows = useMemo(() => {
    const list = [...(data?.endpoints ?? [])];
    const val = (e: ProviderEndpoint) =>
      sort === "price" ? blended(e) : sort === "throughput" ? -(e.throughputP50 ?? -1) : (e.latencyP50 ?? Infinity);
    return list.sort((a, b) => val(a) - val(b));
  }, [data, sort]);

  const best = useMemo(() => {
    const eps = data?.endpoints ?? [];
    const min = (f: (e: ProviderEndpoint) => number | null) => Math.min(...eps.map(f).filter((v): v is number => v != null));
    const max = (f: (e: ProviderEndpoint) => number | null) => Math.max(...eps.map(f).filter((v): v is number => v != null));
    return { price: min(blended), latency: min((e) => e.latencyP50), throughput: max((e) => e.throughputP50) };
  }, [data]);

  return (
    <section className="surface rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
        <div>
          <h2 className="text-md font-semibold text-primary">Provedores de {data?.name.replace(/^[^:]+:\s*/, "") ?? "…"}</h2>
          <p className="text-xs text-tertiary">
            Medido pelo OpenRouter nos últimos 30 min. A ordem da tabela é a fila que o <code className="font-mono">provider.sort</code>{" "}
            montaria.
          </p>
        </div>
        <Segmented
          label="Ordenar provedores"
          options={[
            { value: "price", label: "Preço" },
            { value: "throughput", label: "Tokens/s" },
            { value: "latency", label: "Latência" },
          ]}
          value={sort}
          onChange={setSort}
        />
      </div>

      {error ? (
        <p className="px-5 pb-4 text-sm text-error-primary">Não deu para carregar os provedores: {error}</p>
      ) : (
        <div className="overflow-x-auto px-2 pb-2">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="text-left text-xs text-quaternary">
                <th className="px-3 py-2 font-medium">#</th>
                <th className="px-3 py-2 font-medium">Provedor</th>
                <th className="px-3 py-2 text-right font-medium">Entrada · Saída (US$/M)</th>
                <th className="px-3 py-2 text-right font-medium">1º token p50 · p90</th>
                <th className="px-3 py-2 text-right font-medium">Tokens/s p50</th>
                <th className="px-3 py-2 text-right font-medium">No ar</th>
                <th className="px-3 py-2 font-medium">Escolhido por</th>
              </tr>
            </thead>
            <tbody className={cx("transition-opacity", loading && "opacity-50")}>
              {rows.map((e, i) => (
                <tr key={e.tag} className="border-t border-secondary">
                  <td className="px-3 py-2 text-xs text-quaternary tabular-nums">{i + 1}</td>
                  <td className="px-3 py-2">
                    <span className="font-medium text-primary">{e.provider}</span>
                    <span className="ml-1.5 font-mono text-[11px] text-quaternary">{e.quantization ?? e.tag}</span>
                  </td>
                  <td className={cx("px-3 py-2 text-right tabular-nums", blended(e) === best.price ? "font-semibold text-success-primary" : "text-secondary")}>
                    {money(e.inPerM)} · {money(e.outPerM)}
                  </td>
                  <td className={cx("px-3 py-2 text-right tabular-nums", e.latencyP50 === best.latency ? "font-semibold text-success-primary" : "text-secondary")}>
                    {fmtMs(e.latencyP50)} <span className="text-quaternary">· {fmtMs(e.latencyP90)}</span>
                  </td>
                  <td className={cx("px-3 py-2 text-right tabular-nums", e.throughputP50 === best.throughput ? "font-semibold text-success-primary" : "text-secondary")}>
                    {e.throughputP50 ?? "—"}
                  </td>
                  <td className={cx("px-3 py-2 text-right tabular-nums", e.uptime != null && e.uptime < 95 ? "text-warning-primary" : "text-secondary")}>
                    {e.uptime == null ? "—" : `${Math.round(e.uptime)}%`}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {(served[e.provider] ?? []).map((s) => (
                        <span key={s} className="rounded-full bg-brand-secondary px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-brand-secondary">
                          {s}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length && !loading && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-quaternary">
                    Nenhum provedor listado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
