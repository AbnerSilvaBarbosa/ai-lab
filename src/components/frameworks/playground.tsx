"use client";

import { RefreshCcw01, Send01 } from "@untitledui/icons";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { btn, Segmented } from "@/components/decisions/race";
import { fmtInt, fmtMs } from "@/components/observability/fmt";
import { BENCH_MODELS, FRAMEWORK_INFO, PROVIDER_LABEL } from "@/core/bench/catalog";
import type { BenchDetail, EmailBrief, Framework, MemoryTurn, NfPending, Usage } from "@/core/bench/types";
import { FRAMEWORKS } from "@/core/bench/types";
import { cx } from "@/utils/cx";
import { Demo } from "./demo";

/*
 * Demonstração interativa: cada nível usado como no dia a dia. Você escolhe o framework e o modelo, digita
 * (ou cola um CSV, ou preenche um briefing) e vê o resultado com a mesma demonstração do benchmark.
 * Quem roda é /api/bench/play, com o mesmo código de cada framework.
 */

export type Examples = {
  nf: { id: string; label: string; csv: string }[];
  emails: { id: string; label: string; brief: EmailBrief }[];
};
type Case = { id: string; label: string };
type Ctx = { fw: Framework; model: string };
type PlayResult = { ms: number; usage: Usage; detail?: BenchDetail; turn?: MemoryTurn; profile?: string | null; runId?: string; pending?: NfPending[]; error?: string };

const DEFAULT_MODEL = "opencode-go/deepseek-v4.1-flash";
const input = "w-full rounded-lg bg-primary px-3 py-2 text-sm text-primary ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2";

async function play(ctx: Ctx, body: Record<string, unknown>): Promise<PlayResult> {
  const res = await fetch("/api/bench/play", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ framework: ctx.fw, model: ctx.model, ...body }),
  });
  const j = (await res.json().catch(() => ({ error: `resposta ${res.status}` }))) as PlayResult;
  if (!res.ok || j.error) throw new Error(j.error ?? `resposta ${res.status}`);
  return j;
}

/** Leitura e escrita protegidas do armazenamento local (a página funciona sem ele). */
const load = <T,>(key: string): T | null => {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
const save = (key: string, v: unknown) => {
  try {
    if (v == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {}
};

export function Playground({ level, cases, examples }: { level: number; cases: Case[]; examples?: Examples }) {
  const [fw, setFw] = useState<Framework>("ai-sdk");
  const [model, setModel] = useState(DEFAULT_MODEL);
  const ctx = { fw, model };
  const key = `${level}-${fw}`; // trocar de framework começa do zero (memória e pausa ficam salvas por framework)

  return (
    <section className="surface flex flex-col gap-4 rounded-2xl px-5 py-4">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <div>
          <span className="mb-1.5 block text-xs font-medium text-tertiary">Framework</span>
          <Segmented label="Framework" options={FRAMEWORKS.map((f) => ({ value: f, label: FRAMEWORK_INFO[f].label }))} value={fw} onChange={setFw} />
        </div>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-tertiary">Modelo</span>
          <select value={model} onChange={(e) => setModel(e.target.value)} className="rounded-lg bg-primary px-3 py-2 text-sm text-primary ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2">
            {(["opencode-go", "free", "openrouter"] as const).map((p) => (
              <optgroup key={p} label={PROVIDER_LABEL[p]}>
                {BENCH_MODELS.filter((m) => m.provider === p).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} · {m.note}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      </div>

      {level === 1 && <ChatLevel key={key} ctx={ctx} suggestions={cases.map((c) => c.label)} />}
      {level === 2 && <OneShot key={key} ctx={ctx} level={2} field="line" placeholder="Cole uma linha de venda em texto livre…" suggestions={cases.slice(42, 50).map((c) => c.label)} />}
      {level === 3 && <Ask key={key} ctx={ctx} level={3} placeholder="Pergunte sobre o MRR (dados de jan/2025 a nov/2026)…" suggestions={cases.map((c) => c.label)} />}
      {level === 4 && <MemoryLevel key={key} ctx={ctx} />}
      {level === 5 && <Ask key={key} ctx={ctx} level={5} placeholder="Pergunte sobre as políticas internas ou o FAQ…" suggestions={cases.slice(0, 8).map((c) => c.label)} />}
      {level === 6 && <PipelineLevel key={key} ctx={ctx} examples={examples?.nf ?? []} />}
      {level === 7 && <HitlLevel key={key} ctx={ctx} examples={examples?.nf ?? []} />}
      {level === 8 && <EmailsLevel key={key} ctx={ctx} examples={examples?.emails ?? []} />}
      {level === 9 && <Ask key={key} ctx={ctx} level={9} placeholder="Pergunte algo de financeiro, marketing ou suporte…" suggestions={cases.map((c) => c.label)} />}
    </section>
  );
}

/* ------------------------------------------------------------------ peças comuns */

function Meta({ fw, r }: { fw: Framework; r: { ms: number; usage: Usage } }) {
  return (
    <p className="text-xs text-quaternary tabular-nums">
      {FRAMEWORK_INFO[fw].label} · {fmtMs(r.ms)} · {fmtInt(r.usage.input + r.usage.output)} tokens
    </p>
  );
}

function Suggestions({ items, onPick, disabled }: { items: string[]; onPick: (s: string) => void; disabled?: boolean }) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((s) => (
        <button
          key={s}
          disabled={disabled}
          onClick={() => onPick(s)}
          className="max-w-full truncate rounded-full px-2.5 py-1 text-xs text-tertiary ring-1 ring-secondary outline-brand hover:bg-primary_hover hover:text-secondary focus-visible:outline-2 disabled:opacity-50"
        >
          {s}
        </button>
      ))}
    </div>
  );
}

function Composer({ placeholder, busy, onSend, initial = "" }: { placeholder: string; busy: boolean; onSend: (text: string) => void; initial?: string }) {
  const [text, setText] = useState(initial);
  const send = () => {
    if (!text.trim() || busy) return;
    onSend(text.trim());
    setText("");
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      className="flex gap-2"
    >
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} className={input} disabled={busy} />
      <button type="submit" disabled={busy || !text.trim()} className={btn("primary")}>
        <Send01 className="size-4" /> {busy ? "Rodando…" : "Enviar"}
      </button>
    </form>
  );
}

const ErrorLine = ({ error }: { error?: string }) => (error ? <p className="rounded-lg bg-error-primary px-3 py-2 text-xs text-error-primary">{error}</p> : null);

/** Mantém a lista rolada até o fim quando chega coisa nova. */
function useScrollEnd(dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  // Corpo entre chaves: no Chrome atual scrollIntoView devolve uma Promise, e o efeito não pode devolver nada além de uma função.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [dep]);
  return ref;
}

/* ------------------------------------------------------------------ 1. chat */

function ChatLevel({ ctx, suggestions }: { ctx: Ctx; suggestions: string[] }) {
  const [msgs, setMsgs] = useState<{ prompt: string; answer: string; done?: { ms: number; usage: Usage }; error?: string }[]>([]);
  const busy = msgs.some((m) => !m.done && !m.error);
  const end = useScrollEnd(msgs);

  async function send(prompt: string) {
    const i = msgs.length;
    setMsgs((m) => [...m, { prompt, answer: "" }]);
    const patch = (p: Partial<(typeof msgs)[number]>) => setMsgs((m) => m.map((x, j) => (j === i ? { ...x, ...p } : x)));
    try {
      const res = await fetch("/api/bench/play", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ framework: ctx.fw, model: ctx.model, level: 1, prompt }) });
      if (!res.ok || !res.body) throw new Error(`resposta ${res.status}`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let text = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines.filter((l) => l.trim())) {
          const ev = JSON.parse(line) as { type: "delta"; text: string } | { type: "done"; run: { ms: number; usage: Usage; error?: string } };
          if (ev.type === "delta") patch({ answer: (text += ev.text) });
          else if (ev.run.error) patch({ error: ev.run.error });
          else patch({ done: { ms: ev.run.ms, usage: ev.run.usage } });
        }
      }
    } catch (e) {
      patch({ error: String(e) });
    }
  }

  return (
    <>
      <p className="text-xs text-tertiary">Cada pergunta é independente: o nível 1 não guarda conversa (memória é o nível 4).</p>
      {!msgs.length && <Suggestions items={suggestions} onPick={send} />}
      <div className="flex flex-col gap-3">
        {msgs.map((m, i) => (
          <div key={i} className="flex flex-col gap-1">
            <Demo detail={{ kind: "chat", prompt: m.prompt, answer: m.answer }} fw={ctx.fw} live={m.done ? undefined : m.answer} />
            {m.done && <Meta fw={ctx.fw} r={m.done} />}
            <ErrorLine error={m.error} />
          </div>
        ))}
        <div ref={end} />
      </div>
      <Composer placeholder="Escreva uma pergunta…" busy={busy} onSend={send} />
    </>
  );
}

/* ------------------------------------------------------------------ 3, 5, 9: pergunta e resposta */

function Ask({ ctx, level, placeholder, suggestions }: { ctx: Ctx; level: 3 | 5 | 9; placeholder: string; suggestions: string[] }) {
  const [items, setItems] = useState<{ question: string; r?: PlayResult; error?: string }[]>([]);
  const busy = items.some((x) => !x.r && !x.error);
  const end = useScrollEnd(items);

  async function send(question: string) {
    const i = items.length;
    setItems((x) => [...x, { question }]);
    try {
      const r = await play(ctx, { level, question });
      setItems((x) => x.map((y, j) => (j === i ? { ...y, r } : y)));
    } catch (e) {
      setItems((x) => x.map((y, j) => (j === i ? { ...y, error: String(e) } : y)));
    }
  }

  return (
    <>
      <Suggestions items={suggestions} onPick={send} disabled={busy} />
      <div className="flex flex-col gap-5">
        {items.map((x, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            {x.r?.detail ? <Demo detail={x.r.detail} fw={ctx.fw} /> : <Pending text={x.question} />}
            {x.r && <Meta fw={ctx.fw} r={x.r} />}
            <ErrorLine error={x.error} />
          </div>
        ))}
        <div ref={end} />
      </div>
      <Composer placeholder={placeholder} busy={busy} onSend={send} />
    </>
  );
}

function Pending({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="max-w-[92%] rounded-2xl rounded-br-md bg-brand-solid px-3 py-2 text-sm text-white">{text}</div>
      <p className="self-start text-xs text-quaternary">
        <span className="inline-block size-1.5 animate-pulse rounded-full bg-brand-solid" /> o framework está trabalhando…
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ 2: uma entrada, um resultado */

function OneShot({ ctx, level, field, placeholder, suggestions }: { ctx: Ctx; level: 2; field: "line"; placeholder: string; suggestions: string[] }) {
  const [items, setItems] = useState<{ text: string; r?: PlayResult; error?: string }[]>([]);
  const busy = items.some((x) => !x.r && !x.error);

  async function send(text: string) {
    setItems((x) => [{ text }, ...x]);
    try {
      const r = await play(ctx, { level, [field]: text });
      setItems((x) => x.map((y, j) => (j === 0 ? { ...y, r } : y)));
    } catch (e) {
      setItems((x) => x.map((y, j) => (j === 0 ? { ...y, error: String(e) } : y)));
    }
  }

  return (
    <>
      <Composer placeholder={placeholder} busy={busy} onSend={send} />
      <Suggestions items={suggestions} onPick={send} disabled={busy} />
      {items.map((x, i) => (
        <div key={items.length - i} className="flex flex-col gap-1.5 rounded-xl px-3 py-3 ring-1 ring-secondary">
          {x.r?.detail ? <Demo detail={x.r.detail} fw={ctx.fw} /> : <p className="text-xs text-quaternary">extraindo “{x.text}”…</p>}
          {x.r && <Meta fw={ctx.fw} r={x.r} />}
          <ErrorLine error={x.error} />
        </div>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ 4: memória */

type MemState = { userId: string; session: number; sessions: { threadId: string; turns: MemoryTurn[] }[]; profile: string | null };
const newUser = (): MemState => {
  const userId = `play-${crypto.randomUUID()}`;
  return { userId, session: 1, sessions: [{ threadId: `${userId}-s1`, turns: [] }], profile: null };
};

const MEMORY_SUGGESTIONS = [
  "Oi! Sou a Carla, coordenadora financeira da Escola Pirilampo.",
  "Nossa meta é chegar a R$ 50 mil de MRR até junho.",
  "Prefiro respostas curtas, com valores em reais.",
  "Quem sou eu e qual é a minha meta?",
];

function MemoryLevel({ ctx }: { ctx: Ctx }) {
  const storeKey = `ai-lab:play-l4:${ctx.fw}`;
  const [state, setState] = useState<MemState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const end = useScrollEnd(state);

  // A conversa e o usuário ficam no navegador; a memória de verdade está no Postgres (sobrevive a recarregar).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- leitura única do armazenamento local
    setState(load<MemState>(storeKey) ?? newUser());
  }, [storeKey]);
  useEffect(() => {
    if (state) save(storeKey, state);
  }, [state, storeKey]);
  if (!state) return null;

  async function send(message: string) {
    if (!state) return;
    const thread = state.sessions.at(-1)!.threadId;
    setBusy(true);
    setError(undefined);
    try {
      const r = await play(ctx, { level: 4, userId: state.userId, threadId: thread, message });
      setState((s) => s && { ...s, profile: r.profile ?? s.profile, sessions: s.sessions.map((x) => (x.threadId === thread ? { ...x, turns: [...x.turns, r.turn!] } : x)) });
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  const newSession = () =>
    setState((s) => s && { ...s, session: s.session + 1, sessions: [...s.sessions, { threadId: `${s.userId}-s${s.session + 1}`, turns: [] }] });

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-xs text-tertiary">
        <span>
          Usuário <code className="font-mono">…{state.userId.slice(-6)}</code> · sessão {state.session}
        </span>
        <button onClick={newSession} disabled={busy} className={btn("secondary")}>
          Nova sessão (conversa nova)
        </button>
        <button onClick={() => setState(newUser())} disabled={busy} className={btn("secondary")}>
          <RefreshCcw01 className="size-4" /> Esquecer tudo
        </button>
      </div>
      <p className="text-xs text-quaternary">
        Conte algo sobre você, abra uma nova sessão e pergunte de novo: a janela começa vazia, mas o perfil gravado atravessa. Pode recarregar a página: a memória está no Postgres.
      </p>
      <Demo detail={{ kind: "memory", sessions: state.sessions, profile: state.profile, expect: [], reject: [] }} fw={ctx.fw} />
      <div ref={end} />
      <ErrorLine error={error} />
      <Suggestions items={MEMORY_SUGGESTIONS} onPick={send} disabled={busy} />
      <Composer placeholder="Converse com o assistente…" busy={busy} onSend={send} />
    </>
  );
}

/* ------------------------------------------------------------------ 6 e 7: pipeline de NF */

function CsvEditor({ examples, csv, setCsv, disabled }: { examples: Examples["nf"]; csv: string; setCsv: (v: string) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-tertiary">Carregar exemplo:</span>
        {examples.map((e) => (
          <button key={e.id} disabled={disabled} onClick={() => setCsv(e.csv)} className="rounded-full px-2.5 py-1 text-tertiary ring-1 ring-secondary hover:bg-primary_hover hover:text-secondary disabled:opacity-50" title={e.label}>
            {e.label.split(":")[0]}
          </button>
        ))}
      </div>
      <textarea value={csv} onChange={(e) => setCsv(e.target.value)} disabled={disabled} rows={8} spellCheck={false} className={cx(input, "font-mono text-xs")} />
      <p className="text-xs text-quaternary">Linhas sem origem vão para o LLM; documento ou valor inválido é recusado. Edite à vontade.</p>
    </div>
  );
}

function PipelineLevel({ ctx, examples }: { ctx: Ctx; examples: Examples["nf"] }) {
  const [csv, setCsv] = useState(examples[0]?.csv ?? "");
  const [r, setR] = useState<PlayResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function run() {
    setBusy(true);
    setError(undefined);
    try {
      setR(await play(ctx, { level: 6, csv }));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <CsvEditor examples={examples} csv={csv} setCsv={setCsv} disabled={busy} />
      <button onClick={run} disabled={busy || !csv.trim()} className={cx(btn("primary"), "self-start")}>
        {busy ? "Rodando o pipeline…" : "Rodar o pipeline"}
      </button>
      <ErrorLine error={error} />
      {r?.detail && (
        <div className="flex flex-col gap-1.5">
          <Demo detail={r.detail} fw={ctx.fw} />
          <Meta fw={ctx.fw} r={r} />
        </div>
      )}
    </>
  );
}

type Paused = { runId: string; pending: NfPending[]; ms: number; usage: Usage };

function HitlLevel({ ctx, examples }: { ctx: Ctx; examples: Examples["nf"] }) {
  const storeKey = `ai-lab:play-l7:${ctx.fw}`;
  const [csv, setCsv] = useState(examples[0]?.csv ?? "");
  const [paused, setPaused] = useState<Paused | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ detail: BenchDetail; ms: number; usage: Usage }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  // A pausa fica salva no navegador: dá para recarregar (ou reiniciar o servidor) e aprovar depois.
  useEffect(() => {
    const p = load<Paused>(storeKey);
    if (!p) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- leitura única do armazenamento local
    setPaused(p);
    setChoice(Object.fromEntries(p.pending.map((x) => [x.id, x.gateway])));
  }, [storeKey]);

  async function start() {
    setBusy(true);
    setError(undefined);
    setResult(undefined);
    try {
      const r = await play(ctx, { level: 7, step: "start", csv });
      const p = { runId: r.runId!, pending: r.pending ?? [], ms: r.ms, usage: r.usage };
      setPaused(p);
      save(storeKey, p);
      setChoice(Object.fromEntries(p.pending.map((x) => [x.id, x.gateway])));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function resume() {
    if (!paused) return;
    setBusy(true);
    setError(undefined);
    try {
      const decisions = paused.pending.map((p) => ({ id: p.id, gateway: choice[p.id] ?? p.gateway }));
      const r = await play(ctx, { level: 7, step: "resume", runId: paused.runId, decisions });
      if (r.detail?.kind === "hitl") setResult({ detail: { ...r.detail, pending: paused.pending, resumeMs: r.ms }, ms: paused.ms + r.ms, usage: { input: paused.usage.input + r.usage.input, output: paused.usage.output + r.usage.output } });
      setPaused(null);
      save(storeKey, null);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!paused && (
        <>
          <CsvEditor examples={examples} csv={csv} setCsv={setCsv} disabled={busy} />
          <button onClick={start} disabled={busy || !csv.trim()} className={cx(btn("primary"), "self-start")}>
            {busy ? "Rodando até a pausa…" : "Rodar até a pausa"}
          </button>
        </>
      )}
      {paused && (
        <div className="flex flex-col gap-3 rounded-xl bg-warning-primary/40 px-4 py-3 ring-1 ring-secondary">
          <p className="text-sm font-semibold text-primary">O pipeline está pausado esperando você</p>
          <p className="text-xs text-tertiary">
            O estado está no Postgres (run {paused.runId.slice(0, 8)}). Pode recarregar a página ou até reiniciar o servidor antes de aprovar: a retomada lê só do banco.
          </p>
          {paused.pending.length ? (
            <ul className="flex flex-col gap-2">
              {paused.pending.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="w-10 font-mono text-tertiary">{p.id}</span>
                  <span className="text-quaternary">LLM sugere {p.gateway}</span>
                  <Segmented
                    label={`Gateway de ${p.id}`}
                    disabled={busy}
                    options={[
                      { value: "guru", label: "guru" },
                      { value: "asaas", label: "asaas" },
                    ]}
                    value={choice[p.id] ?? p.gateway}
                    onChange={(v) => setChoice((c) => ({ ...c, [p.id]: v }))}
                  />
                  {p.motivo && <span className="w-full pl-12 text-quaternary">{p.motivo}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-quaternary">Nada ambíguo neste lote: é só confirmar.</p>
          )}
          <div className="flex gap-2">
            <button onClick={resume} disabled={busy} className={btn("primary")}>
              {busy ? "Retomando…" : "Aprovar e retomar"}
            </button>
            <button
              onClick={() => {
                setPaused(null);
                save(storeKey, null);
              }}
              disabled={busy}
              className={btn("secondary")}
            >
              Descartar
            </button>
          </div>
        </div>
      )}
      <ErrorLine error={error} />
      {result && (
        <div className="flex flex-col gap-1.5">
          <Demo detail={result.detail} fw={ctx.fw} />
          <Meta fw={ctx.fw} r={result} />
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ 8: emails */

function EmailsLevel({ ctx, examples }: { ctx: Ctx; examples: Examples["emails"] }) {
  const [brief, setBrief] = useState<EmailBrief>(examples[0]?.brief ?? { produto: "", publico: "", oferta: "", link: "", obrigatorios: [] });
  const [r, setR] = useState<PlayResult>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const set = (k: keyof EmailBrief, v: string) => setBrief((b) => ({ ...b, [k]: k === "obrigatorios" ? v.split(",").map((x) => x.trim()).filter(Boolean) : v }));
  async function run() {
    setBusy(true);
    setError(undefined);
    try {
      setR(await play(ctx, { level: 8, brief }));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  const field = (k: keyof EmailBrief, label: string, hint?: string): ReactNode => (
    <label className="block text-xs">
      <span className="mb-1 block font-medium text-tertiary">{label}</span>
      <input
        value={k === "obrigatorios" ? brief.obrigatorios.join(", ") : (brief[k] as string)}
        onChange={(e) => set(k, e.target.value)}
        disabled={busy}
        placeholder={hint}
        className={input}
      />
    </label>
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-tertiary">Carregar exemplo:</span>
        {examples.map((e) => (
          <button key={e.id} disabled={busy} onClick={() => setBrief(e.brief)} className="rounded-full px-2.5 py-1 text-tertiary ring-1 ring-secondary hover:bg-primary_hover hover:text-secondary disabled:opacity-50">
            {e.label}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("produto", "Produto")}
        {field("publico", "Público")}
        {field("oferta", "Oferta")}
        {field("link", "Link")}
        <div className="sm:col-span-2">{field("obrigatorios", "Tem que aparecer (separado por vírgula)", "15%, 10/12")}</div>
      </div>
      <p className="text-xs text-quaternary">3 tons em paralelo; cada email passa pelas regras fixas e por um revisor LLM; os reprovados são refeitos com o comentário, até 3 ciclos.</p>
      <button onClick={run} disabled={busy || !brief.produto} className={cx(btn("primary"), "self-start")}>
        {busy ? "Gerando e revisando…" : "Gerar os 3 emails"}
      </button>
      <ErrorLine error={error} />
      {r?.detail && (
        <div className="flex flex-col gap-1.5">
          <Demo detail={r.detail} fw={ctx.fw} />
          <Meta fw={ctx.fw} r={r} />
        </div>
      )}
    </>
  );
}
