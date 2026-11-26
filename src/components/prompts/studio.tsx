"use client";

import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { AlertTriangle, Eye, Play, Rocket01, Save01 } from "@untitledui/icons";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/base/badges/badges";
import { fmtInt, fmtMs, fmtTime, fmtTokens } from "@/components/observability/fmt";
import type { PromptOverview } from "@/core/prompts/types";
import { MODELS } from "@/core/models";
import { PROMPT_STORES } from "@/core/prompts/catalog";
import { useSettings } from "@/lib/settings-store";
import { SUGGESTIONS } from "@/lib/suggestions";
import { cx } from "@/utils/cx";
import { PromptGuide } from "./guide";
import { SandboxRun, type SandboxTarget } from "./sandbox-run";
import { StorePicker } from "./store-picker";

const PROMPTS = [
  { value: "analyst", label: "assistant-ui" },
  { value: "ui-driver", label: "ui-sdk" },
];

/** Mini conjunto de perguntas fixas por prompt: testar sempre com as mesmas facilita comparar versões. */
const QUESTIONS: Record<string, string[]> = {
  analyst: SUGGESTIONS.slice(0, 4),
  "ui-driver": [
    "Mostra a receita por categoria em barras, só nos últimos 90 dias",
    "Quero ver matrículas por mês em linha, com a tabela ligada",
    "Qual forma de pagamento tem o maior ticket médio?",
  ],
};

const btn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold outline-brand transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50";
const btnPrimary = `${btn} bg-brand-solid text-white shadow-xs hover:bg-brand-solid_hover`;
const btnSecondary = `${btn} bg-primary text-secondary ring-1 ring-primary ring-inset hover:bg-primary_hover`;

export function PromptStudio() {
  const [promptId, setPromptId] = useState("analyst");
  const [data, setData] = useState<PromptOverview>();
  const [error, setError] = useState<string>();
  const [selected, setSelected] = useState<number>();
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"save" | "publish">();
  const [preview, setPreview] = useState<string>();
  const [showPreview, setShowPreview] = useState(false);
  const { promptStore: store } = useSettings();
  const storeLabel = PROMPT_STORES.find((s) => s.id === store)?.label ?? store;

  // Ao trocar de registro, mostra o carregando de novo (versões são de outro lugar).
  const [shownStore, setShownStore] = useState(store);
  if (shownStore !== store) {
    setShownStore(store);
    setData(undefined);
  }

  const fetchOverview = useCallback(async () => {
    const r = await fetch(`/api/prompts/${promptId}?store=${store}`, { cache: "no-store" });
    const body = (await r.json()) as PromptOverview & { error?: string };
    if (!r.ok) throw new Error(body.error ?? r.statusText);
    return body;
  }, [promptId, store]);

  /** Mostra os dados e seleciona uma versão (padrão: a de produção). */
  const apply = (body: PromptOverview, select?: number) => {
    setData(body);
    setError(undefined);
    const v = body.versions.find((x) => x.version === (select ?? body.production)) ?? body.versions[0];
    setSelected(v?.version);
    setText(v?.template ?? "");
  };
  const reload = async (select?: number) => apply(await fetchOverview(), select);

  useEffect(() => {
    let alive = true;
    fetchOverview().then(
      (b) => alive && apply(b),
      (e) => alive && setError(String(e.message ?? e)),
    );
    return () => {
      alive = false;
    };
  }, [fetchOverview]);

  const current = data?.versions.find((v) => v.version === selected);
  const production = data?.versions.find((v) => v.version === data.production);
  const dirty = !!current && text !== current.template;
  const nextVersion = (data?.versions[0]?.version ?? 0) + 1;

  // Variáveis usadas no texto; as desconhecidas ficam sem valor (o modelo veria "{{x}}").
  const used = useMemo(() => [...new Set([...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))], [text]);
  const unknown = used.filter((v) => data && !(v in data.variables));

  // Prévia do texto final (com o schema e a data preenchidos), só quando aberta.
  useEffect(() => {
    if (!showPreview) return;
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      fetch(`/api/prompts/${promptId}/preview`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ template: text }),
        signal: ctrl.signal,
      })
        .then((r) => r.json())
        .then((b) => setPreview(b.text))
        .catch(() => {});
    }, 300);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [showPreview, text, promptId]);

  const selectVersion = (v: number) => {
    const found = data?.versions.find((x) => x.version === v);
    if (!found) return;
    setSelected(v);
    setText(found.template);
  };

  async function save() {
    setBusy("save");
    try {
      const r = await fetch(`/api/prompts/${promptId}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ template: text, note, store }),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      setNote("");
      await reload(body.version);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(undefined);
    }
  }

  async function publish(version: number) {
    setBusy("publish");
    try {
      const r = await fetch(`/api/prompts/${promptId}/publish`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ version, store }),
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error);
      await reload(version);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4 px-4 pt-[calc(var(--header-h)+1rem)] pb-16">
        <div className="flex flex-wrap items-end justify-between gap-4 pt-2">
          <div className="min-w-0">
            <h1 className="text-display-xs font-semibold tracking-tight text-primary">Prompts</h1>
            <p className="mt-1 max-w-3xl text-md text-tertiary">
              Edite o prompt de sistema de cada experimento, teste no fluxo real (mesmas ferramentas e dados do ClickHouse) e publique
              uma versão nova sem mexer no código.
            </p>
          </div>
          <SegmentedControl
            aria-label="Prompt"
            value={promptId}
            onValueChange={(v) => {
              if (!v) return;
              setData(undefined);
              setPreview(undefined);
              setPromptId(v);
            }}
            className="relative flex rounded-[10px] bg-secondary_alt/70 p-1 ring-1 ring-secondary ring-inset"
          >
            <SegmentedControlIndicator className="obs-seg-indicator absolute rounded-lg bg-primary_alt shadow-sm ring-1 ring-primary ring-inset" />
            {PROMPTS.map((p) => (
              <SegmentedControlItem
                key={p.value}
                value={p.value}
                className="relative z-10 cursor-pointer rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-quaternary transition-colors outline-brand hover:text-secondary focus-visible:outline-2 data-checked:text-secondary"
              >
                {p.label}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
        </div>

        <PromptGuide />
        <StorePicker />

        {error && (
          <p role="alert" className="surface rounded-2xl px-5 py-3 text-sm text-error-primary">
            {error}
          </p>
        )}
        {data && !data.persisted && (
          <div className="surface rounded-2xl px-5 py-3 text-sm">
            <p className="font-semibold text-warning-primary">
              {storeLabel} indisponível: mostrando só o texto do código (o chat também usa esse texto).
            </p>
            {data.missingConfig.length > 0 ? (
              <p className="mt-1 text-tertiary">
                Falta no <code className="font-mono">.env.local</code>: {data.missingConfig.map((k) => <code key={k} className="mr-1.5 font-mono text-secondary">{k}</code>)}
              </p>
            ) : (
              data.error && <p className="mt-1 font-mono text-xs break-words text-tertiary">{data.error}</p>
            )}
          </div>
        )}

        {!data ? (
          <div className="surface h-96 rounded-2xl p-5">
            <div className="skeleton h-full" />
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
            {/* ------------------------------------------------ Versões */}
            <section className="surface flex flex-col overflow-hidden rounded-2xl lg:max-h-[640px]">
              <header className="px-4 pt-4 pb-2">
                <h2 className="text-md font-semibold text-primary">Versões</h2>
                <p className="text-xs text-quaternary">
                  no {storeLabel} · imutáveis
                  {data.consoleLink && (
                    <>
                      {" · "}
                      <a href={data.consoleLink} target="_blank" rel="noreferrer" className="font-medium text-brand-secondary hover:underline">
                        ver lá
                      </a>
                    </>
                  )}
                </p>
              </header>
              <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-2">
                {data.versions.map((v) => {
                  const isProd = v.version === data.production;
                  const active = v.version === selected;
                  return (
                    <li key={v.version}>
                      <button
                        onClick={() => selectVersion(v.version)}
                        aria-current={active || undefined}
                        className={cx(
                          "w-full rounded-xl px-3 py-2.5 text-left outline-brand transition-colors focus-visible:outline-2",
                          active ? "bg-brand-primary_alt ring-1 ring-brand-secondary/30" : "hover:bg-primary_hover",
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-primary">v{v.version}</span>
                          {isProd && (
                            <Badge type="pill-color" color="success" size="sm">
                              produção
                            </Badge>
                          )}
                          <span className="ml-auto text-xs text-quaternary tabular-nums">{v.created_at ? fmtTime(v.created_at) : ""}</span>
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-sm text-tertiary">{v.note}</span>
                        <span className="mt-1 block text-xs text-quaternary tabular-nums">
                          {v.stats
                            ? `${fmtInt(v.stats.runs)} execuções · ${fmtTokens(v.stats.avg_tokens)} tok · ${fmtMs(v.stats.avg_ms)}${v.stats.errors ? ` · ${v.stats.errors} erros` : ""}`
                            : "sem execuções ainda"}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {data.draftStats && (
                <p className="border-t border-secondary/70 px-4 py-2.5 text-xs text-quaternary">
                  Rascunhos testados no sandbox: {fmtInt(data.draftStats.runs)} execuções
                </p>
              )}
            </section>

            {/* ------------------------------------------------ Editor */}
            <section className="surface flex min-w-0 flex-col overflow-hidden rounded-2xl">
              <header className="flex flex-wrap items-center gap-2 px-5 pt-4 pb-3">
                <h2 className="text-md font-semibold text-primary">
                  {dirty ? `Rascunho (a partir da v${selected})` : `v${selected}`}
                </h2>
                {dirty ? (
                  <Badge type="pill-color" color="warning" size="sm">
                    não salvo
                  </Badge>
                ) : (
                  selected === data.production && (
                    <Badge type="pill-color" color="success" size="sm">
                      em produção
                    </Badge>
                  )
                )}
                <div className="ml-auto flex flex-wrap gap-2">
                  <button onClick={() => setShowPreview((v) => !v)} aria-pressed={showPreview} className={btnSecondary}>
                    <Eye className="size-4" />
                    {showPreview ? "Editar template" : "Ver prompt final"}
                  </button>
                  {!dirty && selected !== data.production && selected != null && data.persisted && (
                    <button onClick={() => publish(selected)} disabled={!!busy} className={btnPrimary}>
                      <Rocket01 className="size-4" />
                      {data.production != null && selected < data.production ? `Voltar para v${selected} (rollback)` : `Publicar v${selected}`}
                    </button>
                  )}
                </div>
              </header>

              <div className="px-5">
                {showPreview ? (
                  <pre className="surface-inset h-[420px] overflow-auto rounded-xl px-4 py-3 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-secondary">
                    {preview ?? "Montando…"}
                  </pre>
                ) : (
                  <textarea
                    aria-label="Template do prompt"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    spellCheck={false}
                    className="surface-inset block h-[420px] w-full resize-y rounded-xl px-4 py-3 font-mono text-[12.5px] leading-relaxed text-primary outline-brand focus-visible:outline-2"
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 px-5 pt-3 text-xs">
                <span className="text-quaternary">Variáveis:</span>
                {Object.entries(data.variables).map(([k, desc]) => (
                  <span
                    key={k}
                    title={desc}
                    className={cx(
                      "rounded-md px-1.5 py-0.5 font-mono",
                      used.includes(k) ? "bg-brand-primary_alt text-brand-secondary" : "bg-secondary_alt text-quaternary",
                    )}
                  >
                    {`{{${k}}}`}
                  </span>
                ))}
                {unknown.length > 0 && (
                  <span className="ml-1 inline-flex items-center gap-1 text-warning-primary">
                    <AlertTriangle className="size-3.5" />
                    sem valor: {unknown.map((u) => `{{${u}}}`).join(", ")}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-secondary/70 px-5 py-3">
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="O que mudou e por quê? (ex.: pedir sempre KPIs antes do gráfico)"
                  aria-label="Nota da versão"
                  disabled={!dirty}
                  className="min-w-0 flex-1 rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary outline-brand ring-inset placeholder:text-placeholder focus-visible:outline-2 disabled:opacity-50"
                />
                <button onClick={() => current && setText(current.template)} disabled={!dirty} className={btnSecondary}>
                  Descartar
                </button>
                <button onClick={save} disabled={!dirty || !note.trim() || !!busy || !data.persisted} className={btnPrimary}>
                  <Save01 className="size-4" />
                  Salvar como v{nextVersion}
                </button>
              </div>
            </section>
          </div>
        )}

        {data && (
          <Sandbox
            key={promptId}
            promptId={promptId}
            production={production?.version ?? null}
            candidate={dirty ? { kind: "draft", template: text } : selected != null ? { kind: "version", version: selected } : null}
            candidateLabel={dirty ? `Rascunho (a partir da v${selected})` : `v${selected}`}
          />
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Sandbox */

function Sandbox({
  promptId,
  production,
  candidate,
  candidateLabel,
}: {
  promptId: string;
  production: number | null;
  candidate: SandboxTarget | null;
  candidateLabel: string;
}) {
  const { model } = useSettings();
  const [question, setQuestion] = useState(QUESTIONS[promptId][0]);
  const [compare, setCompare] = useState(true);
  const [run, setRun] = useState<{ id: number; question: string; a?: SandboxTarget; b: SandboxTarget; bLabel: string } | null>(null);

  const sameAsProd = candidate?.kind === "version" && candidate.version === production;
  const canCompare = production != null && !sameAsProd;

  const start = () => {
    if (!candidate || !question.trim()) return;
    setRun({
      id: Date.now(),
      question: question.trim(),
      a: compare && canCompare ? { kind: "version", version: production! } : undefined,
      b: candidate,
      bLabel: candidateLabel,
    });
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="surface rounded-2xl px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-md font-semibold text-primary">Sandbox</h2>
          <p className="text-xs text-quaternary">
            modelo: {MODELS.find((m) => m.id === model)?.label ?? model} (troque no topo) · as execuções aparecem na{" "}
            <Link href="/observabilidade" className="font-medium text-brand-secondary hover:underline">
              Observabilidade
            </Link>{" "}
            como sandbox
          </p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            start();
          }}
          className="mt-3 flex flex-wrap gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            aria-label="Pergunta de teste"
            placeholder="Pergunta de teste"
            className="min-w-0 flex-1 basis-72 rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary outline-brand ring-inset placeholder:text-placeholder focus-visible:outline-2"
          />
          <label className={cx(btnSecondary, !canCompare && "opacity-50")}>
            <input
              type="checkbox"
              checked={compare && canCompare}
              disabled={!canCompare}
              onChange={(e) => setCompare(e.target.checked)}
              className="size-4 accent-brand-600"
            />
            Comparar com produção{production != null ? ` (v${production})` : ""}
          </label>
          <button type="submit" disabled={!candidate || !question.trim()} className={btnPrimary}>
            <Play className="size-4" />
            Rodar
          </button>
        </form>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {QUESTIONS[promptId].map((q) => (
            <button
              key={q}
              onClick={() => setQuestion(q)}
              className={cx(
                "rounded-full px-2.5 py-1 text-xs outline-brand transition-colors focus-visible:outline-2",
                q === question ? "bg-brand-primary_alt text-brand-secondary" : "bg-secondary_alt text-tertiary hover:text-secondary",
              )}
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      {run && (
        <div className={cx("grid gap-4", run.a && "xl:grid-cols-2")}>
          {run.a && (
            <SandboxRun
              key={`a-${run.id}`}
              runId={`sandbox-a-${run.id}`}
              scenario={promptId}
              question={run.question}
              target={run.a}
              title={`Produção · v${production}`}
              tone="gray"
            />
          )}
          <SandboxRun
            key={`b-${run.id}`}
            runId={`sandbox-b-${run.id}`}
            scenario={promptId}
            question={run.question}
            target={run.b}
            title={run.bLabel}
            tone="brand"
          />
        </div>
      )}
    </section>
  );
}
