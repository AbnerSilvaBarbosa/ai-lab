"use client";

import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  getToolName,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from "ai";
import { useEffect, useRef, useState } from "react";
import { ChevronRight, Cursor03, Send01, Stars02, StopCircle } from "@untitledui/icons";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Badge, BadgeWithDot } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { ToolView } from "@/components/genui/tool-view";
import { getSettings } from "@/lib/settings-store";
import { cx } from "@/utils/cx";
import { BROWSER_TOOLS, getAgent, runBrowserTool, takeHumanChanges, type BrowserToolName } from "./agent-bridge";

const SUGGESTIONS = [
  "Mostra a receita por categoria nos últimos 12 meses, em barras",
  "Quero ver a evolução semanal das matrículas de Dados & IA",
  "Qual forma de pagamento tem o maior ticket médio? Mostra com a tabela",
  "Teve efeito a Black Friday? Mostra o uso de cupons em todo o período",
];

/*
 * Chat do experimento ui-sdk, com useChat do AI SDK.
 * Ferramentas `snapshot`, `act` e `query` não têm execute no servidor: chegam aqui,
 * rodam na ponte do ui-sdk e o resultado volta pro modelo (sendAutomaticallyWhen).
 */
export function AgentChat() {
  const [input, setInput] = useState("");
  const turn = useRef(new AbortController());
  const [transport] = useState(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: () => ({ scenario: "ui-driver", ...getSettings(), context: takeHumanChanges() }),
      }),
  );

  const { messages, sendMessage, addToolOutput, status, stop, error } = useChat({
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
    onToolCall({ toolCall }) {
      if (!BROWSER_TOOLS.has(toolCall.toolName)) return; // runQuery roda no servidor
      const tool = toolCall.toolName as BrowserToolName;
      runBrowserTool(tool, toolCall.input, turn.current.signal)
        .then((output) => addToolOutput({ tool, toolCallId: toolCall.toolCallId, output }))
        .catch((e) =>
          addToolOutput({
            tool,
            toolCallId: toolCall.toolCallId,
            state: "output-error",
            errorText: e instanceof Error ? e.message : String(e),
          }),
        );
    },
  });

  // Cria a ponte assim que o painel está na tela (ela registra os componentes ui-sdk).
  useEffect(() => {
    getAgent();
  }, []);

  const busy = status === "submitted" || status === "streaming";
  const bottom = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  function send(text: string) {
    if (!text.trim() || busy) return;
    turn.current = new AbortController();
    sendMessage({ text });
    setInput("");
  }

  return (
    <div data-agent-hidden className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-secondary/70 px-5 py-4">
        <span className="grid size-9 place-items-center rounded-full bg-linear-to-br from-brand-500 to-brand-700 text-white shadow-xs-skeuomorphic">
          <Cursor03 className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-md font-semibold text-primary">Agente do painel</p>
          <p className="text-xs text-tertiary">Opera os controles pela ponte do ui-sdk</p>
        </div>
        <BadgeWithDot type="pill-color" color={busy ? "brand" : "success"} size="sm" className="ml-auto">
          {busy ? "Trabalhando" : "Pronto"}
        </BadgeWithDot>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div className="stagger space-y-2.5">
            <p className="px-1 text-sm text-tertiary">
              Peça uma visão e o agente mexe nos controles do painel. Se você mexer à mão, ele fica sabendo.
            </p>
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                onClick={() => send(s)}
                className="surface-inset pressable group flex w-full items-start gap-2.5 rounded-xl px-3.5 py-3 text-left text-sm font-medium text-secondary hover:text-primary"
              >
                <Stars02 className="mt-0.5 size-4 shrink-0 text-brand-secondary" />
                {s}
              </button>
            ))}
          </div>
        )}
        {messages.map((m) => (
          <Message key={m.id} message={m} />
        ))}
        {status === "submitted" && (
          <p className="flex items-center gap-2 px-1 text-xs text-tertiary">
            <span className="size-1.5 animate-pulse rounded-full bg-brand-solid" />
            Pensando…
          </p>
        )}
        {error && <p className="surface-inset rounded-xl px-3.5 py-2.5 text-xs text-error-primary">{error.message}</p>}
        <div ref={bottom} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex items-start gap-2 border-t border-secondary/70 p-3"
      >
        <Input
          aria-label="Mensagem para o agente"
          value={input}
          onChange={setInput}
          placeholder="Ex.: compare as categorias em 90 dias"
          className="flex-1"
        />
        {busy ? (
          <Button
            color="secondary"
            size="md"
            iconLeading={StopCircle}
            onPress={() => {
              turn.current.abort();
              stop();
            }}
          >
            Parar
          </Button>
        ) : (
          <Button type="submit" color="primary" size="md" iconLeading={Send01} isDisabled={!input.trim()} aria-label="Enviar" />
        )}
      </form>
    </div>
  );
}

function Message({ message }: { message: UIMessage }) {
  if (message.role === "user") {
    const text = message.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    return (
      <div className="animate-rise ml-10 rounded-2xl rounded-br-md bg-linear-to-br from-brand-500 to-brand-700 px-3.5 py-2.5 text-sm text-white shadow-lg shadow-brand-600/20">
        {text}
      </div>
    );
  }

  return (
    <div className="animate-rise space-y-2">
      {message.parts.map((part, i) => {
        if (part.type === "text") {
          return (
            <div key={i} className="prose-chat text-sm leading-relaxed">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{part.text}</ReactMarkdown>
            </div>
          );
        }
        if (!isToolUIPart(part)) return null;

        const name = getToolName(part);
        if (BROWSER_TOOLS.has(name)) return <AgentStep key={i} name={name} part={part} />;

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
    </div>
  );
}

/** Mostra o que o agente fez no painel (ex.: act com os steps). */
function AgentStep({ name, part }: { name: string; part: { state: string; input?: unknown; output?: unknown; errorText?: string } }) {
  const steps = (part.input as { steps?: { ref: string; action: string; args?: unknown[] }[] } | undefined)?.steps;
  const ok = (part.output as { ok?: boolean } | undefined)?.ok;
  const failed = part.state === "output-error" || ok === false;
  const done = part.state === "output-available" || part.state === "output-error";

  return (
    <details className="surface-inset animate-rise group overflow-hidden rounded-xl text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2">
        <span
          className={cx(
            "size-2 shrink-0 rounded-full",
            !done ? "animate-pulse bg-brand-solid" : failed ? "bg-error-solid" : "bg-success-solid",
          )}
        />
        <Badge type="color" color="brand" size="sm" className="font-mono">
          {name}
        </Badge>
        <span className="truncate text-secondary">
          {name === "act" && steps
            ? steps.map((s) => `${s.ref} → ${s.args?.join(", ") ?? s.action}`).join(" · ")
            : name === "snapshot"
              ? "lendo o painel"
              : "procurando componente"}
        </span>
        <ChevronRight className="ml-auto size-3.5 shrink-0 text-quaternary transition-transform group-open:rotate-90" />
      </summary>
      <pre className="max-h-60 overflow-auto border-t border-secondary/70 px-3 py-2 font-mono text-[11px] text-secondary">
        {JSON.stringify(part.errorText ?? part.output ?? part.input, null, 2)}
      </pre>
    </details>
  );
}
