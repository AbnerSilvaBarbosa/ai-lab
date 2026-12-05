"use client";

import {
  ArrowRight,
  CheckCircle,
  Database01,
  User01,
  XCircle,
} from "@untitledui/icons";
import type { ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { fmtInt, fmtMs } from "@/components/observability/fmt";
import type {
  BenchDetail,
  ContextMsg,
  Framework,
  MemoryTurn,
  ToolCallLog,
} from "@/core/bench/types";
import { cx } from "@/utils/cx";

/*
 * Demonstração de cada nível: a mesma execução mostrada do jeito que faz sentido para o que ele testa.
 * Chat vira conversa, memória mostra o que estava no contexto de cada turno e o que ficou gravado,
 * RAG mostra os trechos recuperados, workflow mostra o caminho de cada linha, e assim por diante.
 */

/** Onde cada framework guarda o estado (níveis 4 e 7), no Postgres da bancada. */
const WHERE: Record<"memory" | "hitl", Record<Framework, string>> = {
  memory: {
    "ai-sdk":
      "tabelas nossas: bench_aisdk_l4_profiles (perfil) e bench_aisdk_l4_messages (histórico)",
    mastra:
      "Memory do Mastra: l4.mastra_resources (working memory) e l4.mastra_messages (threads)",
    langchain:
      "LangGraph: l4.store (perfil, entre threads) e l4.checkpoints (a thread)",
  },
  hitl: {
    "ai-sdk": "uma linha nossa em bench_aisdk_l7_runs (jsonb)",
    mastra: "snapshot do workflow em l7.mastra_workflow_snapshot",
    langchain: "checkpoints do grafo em l7.checkpoints",
  },
};

export function Demo({
  detail,
  fw,
  live,
  ok,
  why,
}: {
  detail: BenchDetail;
  fw: Framework;
  live?: string;
  ok?: boolean;
  why?: string;
}) {
  return (
    <div className="flex flex-col gap-2.5 text-sm">
      {render(detail, fw, live)}
      {ok === false && why && (
        <p className="rounded-lg bg-error-primary px-2.5 py-1.5 text-xs text-error-primary">
          Errou: {why}
        </p>
      )}
    </div>
  );
}

function render(d: BenchDetail, fw: Framework, live?: string): ReactNode {
  switch (d.kind) {
    case "chat":
      return (
        <>
          <Bubble from="user">{d.prompt}</Bubble>
          <Bubble
            from="assistant"
            streaming={live !== undefined && live !== d.answer}
          >
            {live ?? d.answer}
          </Bubble>
        </>
      );
    case "extract":
      return <Extract d={d} />;
    case "agent":
      return (
        <>
          <Bubble from="user">{d.question}</Bubble>
          <Calls calls={d.calls} />
          <Bubble from="assistant">{d.answer}</Bubble>
        </>
      );
    case "memory":
      return <Memory d={d} fw={fw} />;
    case "rag":
      return <Rag d={d} />;
    case "pipeline":
      return <Pipeline d={d} />;
    case "hitl":
      return <Hitl d={d} fw={fw} />;
    case "emails":
      return <Emails d={d} />;
    case "supervisor":
      return <Supervisor d={d} />;
  }
}

/* ------------------------------------------------------------------ peças */

function Bubble({
  from,
  children,
  streaming,
  note,
}: {
  from: "user" | "assistant";
  children: ReactNode;
  streaming?: boolean;
  note?: ReactNode;
}) {
  const user = from === "user";
  return (
    <div
      className={cx("flex flex-col gap-1", user ? "items-end" : "items-start")}
    >
      <div
        className={cx(
          "max-w-[92%] rounded-2xl px-3 py-2",
          user
            ? "rounded-br-md bg-brand-solid whitespace-pre-wrap text-white"
            : "rounded-bl-md bg-primary text-secondary ring-1 ring-secondary",
        )}
      >
        {/* Resposta do modelo em Markdown, como nos outros chats do lab. */}
        {!user && typeof children === "string" ? (
          <div className="prose-chat leading-relaxed">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {children}
            </ReactMarkdown>
          </div>
        ) : (
          children
        )}
        {streaming && (
          <span
            className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-brand-solid align-middle"
            aria-hidden
          />
        )}
      </div>
      {note}
    </div>
  );
}

const Label = ({ children }: { children: ReactNode }) => (
  <p className="text-xs font-semibold tracking-wide text-quaternary uppercase">
    {children}
  </p>
);

const short = (v: unknown, n = 140) => {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};
/** Resultado de tool resumido: lista vira "N itens", o resto vira JSON curto. */
const summary = (v: unknown) =>
  Array.isArray(v)
    ? `${v.length} ${v.length === 1 ? "item" : "itens"} · ${short(v[0], 90)}`
    : short(v);

function Calls({ calls }: { calls: ToolCallLog[] }) {
  if (!calls.length)
    return <p className="text-xs text-quaternary">Nenhuma tool chamada.</p>;
  return (
    <ol className="flex flex-col gap-1.5">
      {calls.map((c, i) => (
        <li
          key={i}
          className={cx(
            "surface-inset rounded-lg px-2.5 py-2 text-xs",
            c.error && "ring-1 ring-error_subtle",
          )}
        >
          <p className="flex items-center gap-1.5 font-mono">
            <span className="text-quaternary">{i + 1}.</span>
            {c.agent && (
              <span className="rounded bg-brand-primary_alt px-1 text-brand-secondary">
                {c.agent}
              </span>
            )}
            <span className="font-semibold text-primary">{c.tool}</span>
            <span className="truncate text-tertiary">
              ({short(c.args, 80)})
            </span>
            <span className="ml-auto shrink-0 text-quaternary">
              {fmtMs(c.ms)}
            </span>
          </p>
          <p
            className={cx(
              "mt-0.5 truncate pl-4 font-mono",
              c.error ? "text-error-primary" : "text-tertiary",
            )}
            title={c.error ?? JSON.stringify(c.result)}
          >
            {c.error ? `erro: ${c.error}` : `← ${summary(c.result)}`}
          </p>
        </li>
      ))}
    </ol>
  );
}

function Extract({ d }: { d: Extract<BenchDetail, { kind: "extract" }> }) {
  const got = (d.got ?? {}) as Record<string, unknown>;
  const expected = d.expected;
  const keys = Object.keys(expected ?? got);
  const same = (k: string) =>
    String(got[k] ?? "")
      .toLowerCase()
      .trim() ===
    String(expected?.[k] ?? "")
      .toLowerCase()
      .trim();
  return (
    <>
      <Label>Texto livre</Label>
      <p className="surface-inset rounded-lg px-3 py-2 text-secondary italic">
        “{d.line}”
      </p>
      <Label>
        JSON extraído{expected ? " × gabarito" : ", validado pelo schema"}
        {d.attempts > 1 ? ` · ${d.attempts} tentativas` : ""}
      </Label>
      {!keys.length && (
        <p className="text-xs text-error-primary">
          Nada passou no schema depois das tentativas.
        </p>
      )}
      <table className="w-full text-xs">
        <tbody>
          {keys.map((k) => (
            <tr key={k} className="border-t border-secondary first:border-0">
              <td className="py-1.5 pr-2 font-mono text-quaternary">{k}</td>
              <td
                className={cx(
                  "py-1.5 pr-2 font-mono",
                  !expected || same(k) ? "text-primary" : "text-error-primary",
                )}
              >
                {got[k] == null ? "—" : String(got[k])}
              </td>
              {expected && (
                <>
                  <td className="py-1.5 pr-2 font-mono text-quaternary">
                    {String(expected[k])}
                  </td>
                  <td className="w-4 py-1.5">
                    {same(k) ? (
                      <CheckCircle className="size-3.5 text-success-primary" />
                    ) : (
                      <XCircle className="size-3.5 text-error-primary" />
                    )}
                  </td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function ContextBox({ turn }: { turn: MemoryTurn }) {
  const c = turn.context;
  if (!c) return null;
  return (
    <details className="w-[92%] rounded-lg text-xs ring-1 ring-secondary">
      <summary className="cursor-pointer px-2.5 py-1.5 text-tertiary">
        O que estava no contexto: perfil + {c.window.length}{" "}
        {c.window.length === 1 ? "mensagem" : "mensagens"} da janela ·{" "}
        {fmtInt(turn.inputTokens)} tokens de entrada
      </summary>
      <div className="flex flex-col gap-2 border-t border-secondary px-2.5 py-2">
        <div>
          <p className="mb-1 font-semibold text-secondary">
            Perfil (memória de trabalho)
          </p>
          <pre className="surface-inset rounded-md px-2 py-1.5 font-mono text-[11px] whitespace-pre-wrap text-tertiary">
            {c.profile}
          </pre>
        </div>
        <div>
          <p className="mb-1 font-semibold text-secondary">
            Janela do histórico
          </p>
          {c.window.length ? (
            <Window msgs={c.window} />
          ) : (
            <p className="text-quaternary">
              vazia (thread nova ou sem histórico)
            </p>
          )}
        </div>
      </div>
    </details>
  );
}

function Window({ msgs }: { msgs: ContextMsg[] }) {
  return (
    <ul className="flex flex-col gap-0.5">
      {msgs.map((m, i) => (
        <li key={i} className="flex gap-1.5">
          <span className="w-16 shrink-0 text-quaternary">{m.role}</span>
          <span className="truncate text-tertiary" title={m.text}>
            {m.text || "—"}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Memory({
  d,
  fw,
}: {
  d: Extract<BenchDetail, { kind: "memory" }>;
  fw: Framework;
}) {
  return (
    <>
      {d.sessions.map((s, i) => (
        <section key={s.threadId} className="flex flex-col gap-2">
          <p className="flex items-center gap-2 text-xs text-quaternary">
            <span className="font-semibold text-secondary">Sessão {i + 1}</span>
            <span className="truncate font-mono">
              thread …{s.threadId.slice(-8)}
            </span>
            {i > 0 && (
              <span className="rounded bg-secondary_alt px-1.5">
                conversa nova: só o perfil atravessa
              </span>
            )}
          </p>
          {s.turns.map((t, j) => (
            <div key={j} className="flex flex-col gap-1.5">
              <Bubble from="user">{t.user}</Bubble>
              <Bubble from="assistant" note={<ContextBox turn={t} />}>
                {t.assistant}
              </Bubble>
            </div>
          ))}
        </section>
      ))}
      <div className="rounded-xl bg-brand-primary_alt/50 px-3 py-2.5 ring-1 ring-brand">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-brand-secondary">
          <Database01 className="size-3.5" /> Gravado na memória agora
        </p>
        <p className="mt-0.5 text-xs text-tertiary">{WHERE.memory[fw]}</p>
        <pre className="mt-1.5 font-mono text-[11px] whitespace-pre-wrap text-secondary">
          {d.profile ?? "(nada gravado)"}
        </pre>
      </div>
      {d.expect.length > 0 && (
        <p className="text-xs text-quaternary">
          A última resposta precisa ter:{" "}
          {d.expect.map((g) => g.join(" ou ")).join(" · ")}
          {d.reject.length > 0 && ` · e não pode ter: ${d.reject.join(", ")}`}
        </p>
      )}
    </>
  );
}

function Rag({ d }: { d: Extract<BenchDetail, { kind: "rag" }> }) {
  return (
    <>
      <Bubble from="user">{d.question}</Bubble>
      <Label>
        Trechos recuperados ({d.chunks.length})
        {d.expectedSource === undefined
          ? ""
          : d.expectedSource
            ? ` · fonte certa: ${d.expectedSource}`
            : " · a resposta não está na base"}
      </Label>
      <ol className="flex flex-col gap-1.5">
        {d.chunks.map((c, i) => (
          <li
            key={i}
            className={cx(
              "surface-inset rounded-lg px-2.5 py-2 text-xs",
              c.source === d.expectedSource &&
                "ring-1 ring-fg-success-secondary",
            )}
          >
            <p className="mb-0.5 flex items-center gap-1.5">
              <span
                className={cx(
                  "rounded px-1 font-mono",
                  c.source === d.expectedSource
                    ? "bg-success-primary text-success-primary"
                    : "bg-secondary_alt text-tertiary",
                )}
              >
                {c.source}
              </span>
              {c.source === d.expectedSource && (
                <CheckCircle className="size-3.5 text-success-primary" />
              )}
            </p>
            <p className="line-clamp-3 text-tertiary" title={c.text}>
              {c.text}
            </p>
          </li>
        ))}
      </ol>
      <Bubble from="assistant">{d.answer}</Bubble>
    </>
  );
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <p className="flex flex-wrap items-center gap-1 text-xs">
      {steps.map((s, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <ArrowRight className="size-3 text-quaternary" />}
          <span className="rounded-md bg-secondary_alt px-1.5 py-0.5 font-mono text-secondary">
            {s}
          </span>
        </span>
      ))}
    </p>
  );
}

function Pipeline({ d }: { d: Extract<BenchDetail, { kind: "pipeline" }> }) {
  const out = new Map(d.output.map((r) => [r.id, r]));
  const rej = new Map(d.rejected.map((r) => [r.id, r.motivo]));
  return (
    <>
      <Label>Passos</Label>
      <Steps steps={d.steps} />
      <Label>
        Caminho de cada linha · {d.llmIds.length} no LLM, {d.rejected.length}{" "}
        recusadas
      </Label>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-quaternary">
            <th className="py-1 pr-2 font-medium">id</th>
            <th className="py-1 pr-2 font-medium">cliente</th>
            <th className="py-1 pr-2 font-medium">origem</th>
            <th className="py-1 font-medium">saída</th>
          </tr>
        </thead>
        <tbody>
          {d.input.map((r) => {
            const o = out.get(r.id);
            const llm = d.llmIds.includes(r.id);
            const wrong =
              llm && o && d.truth[r.id] && o.gateway !== d.truth[r.id];
            return (
              <tr key={r.id} className="border-t border-secondary">
                <td className="py-1 pr-2 font-mono text-tertiary">{r.id}</td>
                <td
                  className="max-w-28 truncate py-1 pr-2 text-secondary"
                  title={r.cliente}
                >
                  {r.cliente}
                </td>
                <td className="py-1 pr-2 font-mono text-quaternary">
                  {r.origem || "—"}
                </td>
                <td className="py-1">
                  {rej.has(r.id) ? (
                    <span className="text-error-primary" title={rej.get(r.id)}>
                      recusada: {rej.get(r.id)}
                    </span>
                  ) : o ? (
                    <span
                      className={cx(
                        "font-mono",
                        wrong ? "text-error-primary" : "text-secondary",
                      )}
                      title={llm ? r.descricao : undefined}
                    >
                      {llm && (
                        <span className="mr-1 rounded bg-brand-primary_alt px-1 text-brand-secondary">
                          LLM
                        </span>
                      )}
                      {o.gateway}
                      {wrong && ` (era ${d.truth[r.id]})`}
                    </span>
                  ) : (
                    <span className="text-quaternary">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

function Hitl({
  d,
  fw,
}: {
  d: Extract<BenchDetail, { kind: "hitl" }>;
  fw: Framework;
}) {
  const decided = new Map(d.decisions.map((x) => [x.id, x.gateway]));
  return (
    <ol className="flex flex-col gap-3">
      <li>
        <Label>1 · Pausou para aprovação</Label>
        {d.pending.length ? (
          <ul className="mt-1.5 flex flex-col gap-1">
            {d.pending.map((p) => (
              <li
                key={p.id}
                className="surface-inset rounded-lg px-2.5 py-1.5 text-xs"
              >
                <span className="font-mono text-tertiary">{p.id}</span> · LLM
                sugere <b className="font-mono text-primary">{p.gateway}</b>
                {p.motivo && (
                  <span className="block text-quaternary">{p.motivo}</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-xs text-quaternary">
            Nada ambíguo neste lote: o pipeline não precisou de aprovação.
          </p>
        )}
        <p className="mt-1.5 flex items-start gap-1.5 text-xs text-tertiary">
          <Database01 className="mt-0.5 size-3.5 shrink-0 text-brand-secondary" />
          Estado salvo: {WHERE.hitl[fw]} (run {d.runId.slice(0, 8)})
        </p>
      </li>
      {d.pending.length > 0 && (
        <li>
          <Label>2 · Humano decidiu</Label>
          <ul className="mt-1.5 flex flex-col gap-0.5 text-xs">
            {d.pending.map((p) => {
              const g = decided.get(p.id);
              return (
                <li key={p.id} className="flex items-center gap-1.5">
                  <User01 className="size-3.5 text-quaternary" />
                  <span className="font-mono text-tertiary">{p.id}</span>
                  {g === p.gateway ? (
                    <span className="text-success-primary">aprovou {g}</span>
                  ) : (
                    <span className="text-warning-primary">
                      corrigiu {p.gateway} → {g}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </li>
      )}
      <li>
        <Label>3 · Retomou só do Postgres (objetos novos)</Label>
        <p className="mt-1 text-xs text-secondary">
          Retomada em <b>{fmtMs(d.resumeMs)}</b> · {d.output.length} linhas no
          CSV final · {d.rejected.length} recusadas
        </p>
      </li>
    </ol>
  );
}

function Emails({ d }: { d: Extract<BenchDetail, { kind: "emails" }> }) {
  return (
    <>
      <p className="text-xs text-tertiary">
        <b className="text-secondary">{d.brief.produto}</b> · {d.brief.oferta} ·{" "}
        {d.cycles} {d.cycles === 1 ? "ciclo" : "ciclos"} · {d.llmCalls} chamadas
        ao LLM
      </p>
      {d.emails.map((e) => (
        <article
          key={e.tom}
          className={cx(
            "rounded-xl px-3 py-2.5 ring-1",
            e.aprovado ? "ring-secondary" : "ring-error_subtle",
          )}
        >
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
            {e.aprovado ? (
              <CheckCircle className="size-3.5 text-success-primary" />
            ) : (
              <XCircle className="size-3.5 text-error-primary" />
            )}
            <span className="text-secondary capitalize">{e.tom}</span>
            <span className="font-normal text-quaternary">
              {e.aprovado
                ? "aprovado pelo revisor"
                : "reprovado no último ciclo"}
            </span>
          </p>
          <p className="text-xs whitespace-pre-wrap text-secondary">
            {e.texto}
          </p>
          {e.feedback && !e.aprovado && (
            <p className="mt-1.5 text-xs text-error-primary">
              Revisor: {e.feedback}
            </p>
          )}
        </article>
      ))}
    </>
  );
}

function Supervisor({
  d,
}: {
  d: Extract<BenchDetail, { kind: "supervisor" }>;
}) {
  return (
    <>
      <Bubble from="user">{d.question}</Bubble>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="rounded-md bg-brand-solid px-2 py-0.5 font-semibold text-white">
          supervisor
        </span>
        <ArrowRight className="size-3 text-quaternary" />
        {d.agents.length ? (
          d.agents.map((a, i) => (
            <span
              key={i}
              className="rounded-md bg-brand-primary_alt px-2 py-0.5 font-semibold text-brand-secondary"
            >
              {a}
            </span>
          ))
        ) : (
          <span className="text-quaternary">
            não delegou (respondeu sozinho)
          </span>
        )}
      </div>
      <Calls calls={d.calls} />
      <Bubble from="assistant">{d.answer}</Bubble>
    </>
  );
}
