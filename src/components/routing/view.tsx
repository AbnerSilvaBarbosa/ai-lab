"use client";

import { AlertTriangle, Coins01, Lightning01, PlayCircle, RefreshCw01, Route } from "@untitledui/icons";
import { useMemo, useState } from "react";
import { btn, Segmented } from "@/components/decisions/race";
import { useNow } from "@/components/decisions/shared";
import { fmtMs, fmtUsd } from "@/components/observability/fmt";
import {
  DEFAULT_POOL,
  DEFAULT_PROMPT,
  ROUTING_MODELS,
  STRATEGIES,
  type RoutingModelId,
  type Strategy,
  type StrategyGroup,
} from "@/core/routing/catalog";
import type { RouteRun } from "@/core/routing/types";
import { cx } from "@/utils/cx";
import { ProviderBoard, useBoard } from "./board";

/*
 * Corrida de estratégias de roteamento: o mesmo prompt vai, ao mesmo tempo, para cada estratégia
 * (cada uma é só um JSON diferente no pedido). O cartão mostra quem atendeu, quanto custou e o tempo.
 * Com 3 rodadas dá para ver o balanceamento padrão trocando de provedor e os `sort` ficando no mesmo.
 */

type Cell = { status: "running" | "done"; startedAt: number; run?: RouteRun & { strategy: string } };
type Scope = StrategyGroup | "all";

const short = (id?: string) => (id ? id.split("/").pop()!.replace(/:free$/, " (free)") : "—");
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function RoutingView() {
  const [model, setModel] = useState<RoutingModelId>(ROUTING_MODELS[0].id);
  const [pool, setPool] = useState<RoutingModelId[]>(DEFAULT_POOL);
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
  const [scope, setScope] = useState<Scope>("all");
  const [rounds, setRounds] = useState(1);
  const [cells, setCells] = useState<Record<string, Cell[]>>({});
  const [running, setRunning] = useState(false);
  const [ranFor, setRanFor] = useState<RoutingModelId>();
  const board = useBoard(model);

  const modelInfo = ROUTING_MODELS.find((m) => m.id === model)!;
  const chosen = STRATEGIES.filter((s) => (scope === "all" || s.group === scope) && (!s.needsFree || modelInfo.free));

  async function run() {
    setRunning(true);
    setRanFor(model);
    setCells({});
    const text = prompt.trim();
    for (let round = 0; round < rounds; round++) {
      await Promise.all(
        chosen.map(async (s) => {
          const startedAt = performance.now();
          setCells((c) => ({ ...c, [s.id]: [...(c[s.id] ?? []), { status: "running", startedAt }] }));
          const result = await fetch("/api/routing", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ strategy: s.id, model, pool, prompt: text }),
          })
            .then((r) => r.json())
            .catch((e) => ({ strategy: s.id, ok: false, ms: 0, text: "", request: {}, error: String(e) }));
          setCells((c) => {
            const list = [...(c[s.id] ?? [])];
            list[round] = { status: "done", startedAt, run: result };
            return { ...c, [s.id]: list };
          });
        }),
      );
    }
    setRunning(false);
    board.refresh();
  }

  // Quem caiu em qual provedor (só as estratégias de um modelo, e só se o modelo da tabela for o da corrida).
  const served = useMemo(() => {
    const out: Record<string, string[]> = {};
    if (ranFor !== model) return out;
    for (const s of STRATEGIES.filter((x) => x.group === "provider")) {
      for (const c of cells[s.id] ?? []) {
        const p = c.run?.ok ? c.run.provider : undefined;
        if (p && !out[p]?.includes(s.label)) (out[p] ??= []).push(s.label);
      }
    }
    return out;
  }, [cells, model, ranFor]);

  const winners = useMemo(() => winnersOf(cells), [cells]);
  const spent = Object.values(cells)
    .flat()
    .reduce((sum, c) => sum + (c.run?.cost ?? 0), 0);
  const credits = board.data?.credits;
  const lowCredit = credits != null && credits.remaining < 0.01;
  const needsPaid = chosen.some((s) => !s.free);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 pt-[calc(var(--header-h)+1rem)] pb-16">
        <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
          <div className="max-w-3xl">
            <h1 className="text-display-xs font-semibold tracking-tight text-primary">Roteamento</h1>
            <p className="mt-1 text-md text-tertiary">
              O OpenRouter escolhe por você em dois níveis: <strong className="font-semibold text-secondary">qual provedor</strong> serve o
              modelo e, com uma lista de modelos, <strong className="font-semibold text-secondary">qual modelo</strong> responde. Cada
              estratégia abaixo é só um JSON diferente no pedido.
            </p>
          </div>
          <div className="surface flex items-center gap-3 rounded-xl px-3.5 py-2 text-sm">
            <Coins01 className="size-4 text-quaternary" />
            <span className="text-tertiary">
              Saldo{" "}
              <strong className={cx("font-semibold tabular-nums", lowCredit ? "text-error-primary" : "text-primary")}>
                {credits ? fmtUsd(credits.remaining) : "…"}
              </strong>
            </span>
            {spent > 0 && (
              <span className="text-tertiary">
                · esta corrida <strong className="font-semibold text-primary tabular-nums">{fmtUsd(spent)}</strong>
              </span>
            )}
          </div>
        </div>

        <Explainer />

        <section className="surface space-y-4 rounded-2xl px-5 py-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-tertiary">Prompt (o mesmo para todas as estratégias)</span>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !running && prompt.trim()) run();
              }}
              rows={2}
              className="w-full resize-y rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2"
            />
          </label>

          <div className="grid gap-4 lg:grid-cols-2">
            <fieldset>
              <legend className="mb-1.5 text-xs font-medium text-tertiary">
                Modelo da tabela e das estratégias de <strong className="font-semibold">provedor</strong>
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {ROUTING_MODELS.map((m) => (
                  <Chip key={m.id} active={model === m.id} onClick={() => setModel(m.id)} disabled={running}>
                    {m.label}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-1.5 text-xs font-medium text-tertiary">
                Lista de modelos das estratégias de <strong className="font-semibold">modelo</strong> (a ordem conta no fallback)
              </legend>
              <div className="flex flex-wrap gap-1.5">
                {ROUTING_MODELS.map((m) => {
                  const idx = pool.indexOf(m.id);
                  return (
                    <Chip
                      key={m.id}
                      active={idx >= 0}
                      disabled={running || (idx >= 0 && pool.length === 1)}
                      onClick={() => setPool((p) => (idx >= 0 ? p.filter((x) => x !== m.id) : [...p, m.id]))}
                    >
                      {idx >= 0 && <span className="mr-1 font-mono text-[11px] opacity-70">{idx + 1}</span>}
                      {m.label}
                    </Chip>
                  );
                })}
              </div>
            </fieldset>
          </div>

          <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
            <div>
              <span className="mb-1.5 block text-xs font-medium text-tertiary">Comparar</span>
              <Segmented
                label="Comparar"
                disabled={running}
                options={[
                  { value: "all", label: "Tudo" },
                  { value: "provider", label: "Provedores" },
                  { value: "model", label: "Modelos" },
                ]}
                value={scope}
                onChange={setScope}
              />
            </div>
            <div>
              <span className="mb-1.5 block text-xs font-medium text-tertiary">Rodadas</span>
              <Segmented
                label="Rodadas"
                disabled={running}
                options={[
                  { value: 1, label: "1" },
                  { value: 3, label: "3" },
                ]}
                value={rounds}
                onChange={setRounds}
              />
            </div>
            <p className="max-w-md text-xs text-quaternary">
              {chosen.length * rounds} pedidos · resposta de até 300 tokens, sem raciocínio. Nos modelos pagos daqui, cada pedido custa
              por volta de US$ 0,0001.
            </p>
            <button
              onClick={run}
              disabled={running || !prompt.trim() || (lowCredit && needsPaid)}
              className={cx(btn("primary"), "ml-auto")}
            >
              <PlayCircle className="size-4" /> {running ? "Correndo…" : "Correr"}
              <kbd className="ml-1 hidden rounded bg-white/15 px-1 font-sans text-[11px] sm:inline">⌘↵</kbd>
            </button>
          </div>
          {lowCredit && needsPaid && (
            <p className="flex items-start gap-1.5 text-xs text-tertiary">
              <AlertTriangle className="mt-px size-3.5 shrink-0 text-fg-warning-primary" />
              Saldo abaixo de 1 centavo: as estratégias pagas vão falhar com 402. Escolha “Provedores” com um modelo que tenha :free, ou
              ponha crédito no OpenRouter.
            </p>
          )}
        </section>

        {(["provider", "model"] as const)
          .filter((g) => scope === "all" || scope === g)
          .map((g) => (
            <section key={g} className="space-y-2.5">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-secondary">
                {g === "provider" ? <Lightning01 className="size-4 text-quaternary" /> : <Route className="size-4 text-quaternary" />}
                {g === "provider" ? `Um modelo, vários provedores · ${modelInfo.label}` : `Vários modelos · ${pool.map((p) => short(p)).join(", ")}`}
              </h2>
              <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                {STRATEGIES.filter((s) => s.group === g).map((s) => (
                  <StrategyCard
                    key={s.id}
                    strategy={s}
                    cells={cells[s.id]}
                    unavailable={s.needsFree && !modelInfo.free ? `${modelInfo.label} não tem versão :free` : undefined}
                    badges={winners[s.id]}
                  />
                ))}
              </div>
            </section>
          ))}

        <ProviderBoard data={board.data} loading={board.loading} error={board.error} served={served} />
        <button onClick={board.refresh} className={cx(btn("secondary"), "self-start")}>
          <RefreshCw01 className="size-4" /> Atualizar provedores
        </button>
      </div>
    </div>
  );
}

function Chip({ active, disabled, onClick, children }: { active: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cx(
        "rounded-full px-3 py-1 text-sm font-medium ring-1 outline-brand transition-colors focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-60",
        active ? "bg-brand-secondary text-brand-secondary ring-brand" : "bg-primary text-tertiary ring-secondary hover:text-secondary",
      )}
    >
      {children}
    </button>
  );
}

/** Destaques entre as estratégias que já terminaram: média das rodadas que deram certo. */
function winnersOf(cells: Record<string, Cell[]>) {
  const stats = Object.entries(cells)
    .map(([id, list]) => {
      const ok = list.map((c) => c.run).filter((r): r is NonNullable<Cell["run"]> => !!r?.ok);
      return {
        id,
        cost: avg(ok.map((r) => r.cost ?? 0)),
        ttft: avg(ok.flatMap((r) => (r.ttftMs != null ? [r.ttftMs] : []))),
        tps: avg(ok.flatMap((r) => (r.tokensPerSec != null ? [r.tokensPerSec] : []))),
        paid: ok.some((r) => (r.cost ?? 0) > 0),
      };
    })
    .filter((s) => s.cost != null);
  const out: Record<string, string[]> = {};
  const mark = (id: string | undefined, label: string) => id && (out[id] ??= []).push(label);
  const paid = stats.filter((s) => s.paid);
  mark(paid.sort((a, b) => a.cost! - b.cost!)[0]?.id, "menor custo");
  mark([...stats].filter((s) => s.ttft != null).sort((a, b) => a.ttft! - b.ttft!)[0]?.id, "1º token mais rápido");
  mark([...stats].filter((s) => s.tps != null).sort((a, b) => b.tps! - a.tps!)[0]?.id, "mais tokens/s");
  return out;
}

function StrategyCard({
  strategy: s,
  cells,
  unavailable,
  badges,
}: {
  strategy: Strategy;
  cells?: Cell[];
  unavailable?: string;
  badges?: string[];
}) {
  const runningCell = cells?.find((c) => c.status === "running");
  const now = useNow(!!runningCell);
  const done = (cells ?? []).filter((c) => c.status === "done" && c.run).map((c) => c.run!);
  const last = done.at(-1);
  // Só a parte de roteamento, com nomes genéricos: o que muda de uma estratégia para outra.
  const body = s.build({ model: "<modelo>", pool: ["<modelo 1>", "<modelo 2>"] } as unknown as { model: RoutingModelId; pool: RoutingModelId[] });

  return (
    <article className={cx("surface flex min-w-0 flex-col gap-3 rounded-2xl px-4 py-3.5", unavailable && "opacity-60")}>
      <header>
        <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-primary">
          {s.label}
          {s.shortcut && <code className="rounded bg-secondary_alt px-1.5 py-px font-mono text-[11px] font-medium text-tertiary">{s.shortcut}</code>}
          {s.free && <span className="rounded-full bg-success-secondary px-2 py-px text-[11px] font-medium text-success-primary">grátis</span>}
          {badges?.map((b) => (
            <span key={b} className="rounded-full bg-brand-secondary px-2 py-px text-[11px] font-medium text-brand-secondary">
              {b}
            </span>
          ))}
        </p>
        <p className="mt-1 text-xs text-tertiary">{s.how}</p>
      </header>

      <pre className="surface-inset rounded-lg px-3 py-2 font-mono text-[11px] leading-relaxed break-words whitespace-pre-wrap text-secondary">
        {JSON.stringify(body, null, 1).replace(/\n\s*/g, " ")}
      </pre>

      {unavailable ? (
        <p className="text-xs text-quaternary">{unavailable}.</p>
      ) : !cells?.length ? (
        <p className="text-xs text-quaternary">Ainda não correu.</p>
      ) : (
        <>
          {last?.ok && (
            <div>
              <p className="flex flex-wrap items-baseline gap-x-2 text-lg font-semibold text-primary">
                {last.provider ?? "—"}
                <span className="text-sm font-medium text-tertiary">{short(last.model)}</span>
              </p>
              <dl className="mt-1.5 grid grid-cols-4 gap-2 text-xs">
                <Metric label="1º token" value={fmtMs(avg(done.flatMap((r) => (r.ok && r.ttftMs != null ? [r.ttftMs] : []))))} />
                <Metric label="Total" value={fmtMs(avg(done.filter((r) => r.ok).map((r) => r.ms)))} />
                <Metric label="Tokens/s" value={String(Math.round(avg(done.flatMap((r) => (r.tokensPerSec ? [r.tokensPerSec] : []))) ?? 0) || "—")} />
                <Metric label="Custo" value={fmtUsd(avg(done.filter((r) => r.ok).map((r) => r.cost ?? 0)))} />
              </dl>
            </div>
          )}

          {cells.length > 1 || runningCell || done.some((r) => !r.ok) ? (
            <ol className="space-y-1 text-xs">
              {cells.map((c, i) => (
                <li key={i} className="flex items-center gap-2 tabular-nums">
                  <span className="w-5 text-quaternary">#{i + 1}</span>
                  {c.status === "running" ? (
                    <span className="text-tertiary">esperando… {fmtMs(now - c.startedAt)}</span>
                  ) : c.run?.ok ? (
                    <span className="text-secondary">
                      {c.run.provider} · {short(c.run.model)} · {fmtMs(c.run.ttftMs)} · {fmtUsd(c.run.cost)}
                    </span>
                  ) : (
                    <span className="line-clamp-2 text-error-primary" title={c.run?.error}>
                      {friendlyError(c.run?.error)}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          ) : null}

          {last?.routing && (
            <details className="group text-xs">
              <summary className="cursor-pointer text-tertiary hover:text-secondary">
                Por que esse? <span className="text-quaternary">{last.routing.available} de {last.routing.total} opções no ar</span>
              </summary>
              <p className="mt-1.5 text-quaternary">
                estratégia <code className="font-mono">{last.routing.strategy}</code> · região {last.routing.region} · tentativa{" "}
                {last.routing.attempt}. Primeiros candidatos, na ordem do OpenRouter:
              </p>
              <ol className="mt-1 space-y-0.5">
                {last.routing.candidates.map((c, i) => (
                  <li key={i} className={cx("flex gap-2", c.selected ? "font-semibold text-brand-secondary" : "text-tertiary")}>
                    <span className="w-4 text-quaternary">{i + 1}</span>
                    {c.provider} <span className="text-quaternary">{short(c.model)}</span>
                    {c.selected && " ← atendeu"}
                  </li>
                ))}
              </ol>
            </details>
          )}

          {last?.ok && last.text && (
            <details className="text-xs">
              <summary className="cursor-pointer text-tertiary hover:text-secondary">Resposta</summary>
              <p className="mt-1.5 whitespace-pre-wrap text-secondary">{last.text}</p>
            </details>
          )}
        </>
      )}
    </article>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface-inset rounded-lg px-2 py-1.5">
      <dt className="text-[11px] text-quaternary">{label}</dt>
      <dd className="font-semibold text-primary tabular-nums">{value}</dd>
    </div>
  );
}

function friendlyError(e?: string) {
  if (!e) return "falhou";
  const status = e.match(/^(\d{3}):/)?.[1];
  // O corpo de erro do OpenRouter é JSON: {"error":{"message":"..."}}. Mostra só a mensagem.
  let msg = e.replace(/^\d{3}:\s*/, "");
  try {
    msg = (JSON.parse(msg) as { error?: { message?: string } }).error?.message ?? msg;
  } catch {}
  if (status === "429") return "429: limite de uso (o provedor grátis está cheio ou você passou de 20/min). Tente de novo em instantes.";
  if (status === "402") return "402: sem saldo no OpenRouter.";
  return `${status ? `${status}: ` : ""}${msg}`.slice(0, 220);
}

function Explainer() {
  const items = [
    {
      t: "Nível 1: o provedor",
      d: "O mesmo modelo aberto roda em vários provedores (DeepInfra, Together, CoreWeave…), cada um com preço, latência e velocidade. Sem nada no pedido, o OpenRouter sorteia entre os bons. Com provider.sort ele segue uma fila.",
    },
    {
      t: "Nível 2: o modelo",
      d: "Com models: [...] o OpenRouter tenta o 1º e cai para o próximo se falhar. Com sort.partition: \"none\" ele junta os provedores de todos os modelos e pega o melhor no critério pedido. O Auto Router escolhe pelo conteúdo do pedido.",
    },
    {
      t: "Como saber quem atendeu",
      d: "Cada pedaço do stream traz provider e model, e o último traz usage.cost (o custo real). Com o cabeçalho X-OpenRouter-Metadata: enabled vem também a lista de candidatos e qual foi escolhido.",
    },
  ];
  return (
    <details className="surface group rounded-2xl" open>
      <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3 text-sm font-semibold text-primary">
        Como o OpenRouter escolhe
        <span className="text-xs font-normal text-quaternary group-open:hidden">mostrar</span>
        <span className="hidden text-xs font-normal text-quaternary group-open:inline">esconder</span>
      </summary>
      <div className="grid gap-3 px-5 pb-4 md:grid-cols-3">
        {items.map((i) => (
          <div key={i.t} className="surface-inset rounded-xl px-4 py-3">
            <p className="text-sm font-semibold text-primary">{i.t}</p>
            <p className="mt-1 text-sm text-tertiary">{i.d}</p>
          </div>
        ))}
      </div>
    </details>
  );
}
