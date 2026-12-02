"use client";

import { useChat } from "@ai-sdk/react";
import { ServedBy } from "@/components/ai/served-by";
import { DefaultChatTransport, getToolName, isToolUIPart, type UIMessage } from "ai";
import { Monitor01 } from "@untitledui/icons";
import { useEffect, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AiStatus } from "@/components/ai/ai-status";
import { ToolView } from "@/components/genui/tool-view";
import { fmtInt, fmtMs } from "@/components/observability/fmt";
import { getSettings } from "@/lib/settings-store";
import { cx } from "@/utils/cx";

/*
 * Uma coluna do sandbox: manda UMA pergunta com um prompt específico (versão salva
 * ou rascunho) pela mesma rota /api/chat, com as mesmas ferramentas e dados reais.
 * Tokens e tempo chegam nos metadados da mensagem (messageMetadata do AI SDK).
 */

type Meta = {
  model?: string;
  promptVersion?: number | null;
  durationMs?: number;
  servedModel?: string;
  servedProvider?: string;
  fallback?: boolean;
  usage?: { inputTokens?: number; outputTokens?: number; outputTokenDetails?: { reasoningTokens?: number } };
};

export type SandboxTarget = { kind: "version"; version: number } | { kind: "draft"; template: string };

const BROWSER_TOOLS = new Set(["snapshot", "act", "query"]);

export function SandboxRun({
  runId,
  scenario,
  question,
  target,
  title,
  tone,
}: {
  runId: string;
  scenario: string;
  question: string;
  target: SandboxTarget;
  title: string;
  tone: "brand" | "gray";
}) {
  const { messages, sendMessage, status, error, stop } = useChat<UIMessage<Meta>>({
    id: runId,
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: () => ({
        scenario,
        source: "sandbox",
        ...getSettings(),
        ...(target.kind === "version" ? { promptVersion: target.version } : { promptTemplate: target.template }),
      }),
    }),
  });

  // Envia uma vez ao montar. Adiado e cancelável: no StrictMode (dev) o React desmonta e
  // remonta, e o useChat chama chat.stop() na desmontagem, o que mataria um envio imediato.
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    const id = setTimeout(() => {
      sent.current = true;
      sendMessage({ text: question });
    }, 0);
    return () => clearTimeout(id);
  }, [question, sendMessage]);

  const reply = messages.find((m) => m.role === "assistant");
  const meta = reply?.metadata;
  const busy = status === "submitted" || status === "streaming";
  const steps = reply?.parts.filter((p) => p.type === "step-start").length ?? 0;

  return (
    <section className="surface flex min-w-0 flex-col overflow-hidden rounded-2xl">
      <header className="flex items-center justify-between gap-3 border-b border-secondary/70 px-4 py-3">
        <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-primary">
          <span
            className={cx(
              "grid size-6 shrink-0 place-items-center rounded-md text-xs font-bold",
              tone === "brand" ? "bg-brand-solid text-white" : "bg-tertiary text-secondary",
            )}
          >
            {tone === "gray" ? "A" : "B"}
          </span>
          <span className="truncate">{title}</span>
        </p>
        {busy ? (
          <button onClick={stop} className="shrink-0 text-xs font-semibold text-tertiary hover:text-secondary">
            Parar
          </button>
        ) : null}
      </header>

      <div className="min-h-40 flex-1 space-y-3 px-4 py-4">
        {!reply && busy && <AiStatus activity="thinking" />}
        {reply?.parts.map((part, i) => {
          if (part.type === "text") {
            return (
              <div key={i} className="prose-chat text-sm leading-relaxed">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{part.text}</ReactMarkdown>
              </div>
            );
          }
          if (!isToolUIPart(part)) return null;
          const name = getToolName(part);
          if (BROWSER_TOOLS.has(name)) return <BrowserToolCall key={i} name={name} input={part.input} />;
          return (
            <ToolView
              key={i}
              toolName={name}
              status={part.state === "output-error" ? "error" : part.state === "output-available" ? "done" : "loading"}
              input={part.input}
              output={part.state === "output-available" ? part.output : undefined}
              errorText={part.state === "output-error" ? part.errorText : undefined}
            />
          );
        })}
        {reply && busy && reply.parts.at(-1)?.type !== "text" && <AiStatus activity="analyzing" />}
        {error && <p className="rounded-lg bg-error-primary px-3 py-2 text-sm text-error-primary">{error.message}</p>}
      </div>

      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-secondary/70 bg-secondary_alt/40 px-4 py-2.5 text-xs text-tertiary tabular-nums">
        <Stat label="tempo" value={meta?.durationMs != null ? fmtMs(meta.durationMs) : busy ? "…" : "—"} />
        <Stat label="entrada" value={meta?.usage ? `${fmtInt(meta.usage.inputTokens)} tok` : "—"} />
        <Stat label="saída" value={meta?.usage ? `${fmtInt(meta.usage.outputTokens)} tok` : "—"} />
        <Stat label="passos" value={steps ? String(steps) : "—"} />
        <ServedBy meta={meta} always />
        {meta?.promptVersion != null && (
          <span className="ml-auto text-quaternary">{meta.promptVersion === 0 ? "rascunho" : `prompt v${meta.promptVersion}`}</span>
        )}
      </footer>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <span>
      <span className="text-quaternary">{label}</span> <span className="font-semibold text-secondary">{value}</span>
    </span>
  );
}

/** Ferramentas do ui-sdk rodam no navegador, ao lado do painel. Aqui não há painel: mostramos o plano. */
function BrowserToolCall({ name, input }: { name: string; input: unknown }) {
  const steps = (input as { steps?: { ref?: string; action?: string; args?: unknown[] }[] } | undefined)?.steps;
  return (
    <div className="surface-inset rounded-xl px-3.5 py-3 text-sm">
      <p className="flex items-center gap-2 font-semibold text-primary">
        <Monitor01 className="size-4 text-brand-secondary" />
        <span className="font-mono">{name}</span>
        <span className="text-xs font-normal text-quaternary">roda no navegador · não executada no sandbox</span>
      </p>
      {steps?.length ? (
        <ul className="mt-2 space-y-1">
          {steps.map((s, i) => (
            <li key={i} className="text-secondary">
              <span className="font-medium">{s.ref}</span>
              <span className="text-quaternary"> → </span>
              {s.action === "toggle" ? "alternar" : (s.args ?? []).map((a) => JSON.stringify(a)).join(", ")}
            </li>
          ))}
        </ul>
      ) : (
        <pre className="mt-2 overflow-x-auto font-mono text-xs text-tertiary">{JSON.stringify(input, null, 2)}</pre>
      )}
    </div>
  );
}
