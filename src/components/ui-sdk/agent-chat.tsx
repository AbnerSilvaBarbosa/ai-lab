"use client";

import { useChat } from "@ai-sdk/react";
import { ServedBy, type ServedMeta } from "@/components/ai/served-by";
import {
  DefaultChatTransport,
  getToolName,
  isToolUIPart,
  lastAssistantMessageIsCompleteWithToolCalls,
  type UIMessage,
} from "ai";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AlertCircle, Check, ChevronRight, Cursor03, Send01, Stars02, StopCircle } from "@untitledui/icons";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Badge, BadgeWithDot } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { AiStatus, Orb, activityOf } from "@/components/ai/ai-status";
import { ToolView } from "@/components/genui/tool-view";
import { getSettings } from "@/lib/settings-store";
import { cx } from "@/utils/cx";
import {
  BROWSER_TOOLS,
  actProgressStore,
  describeSteps,
  getAgent,
  runBrowserTool,
  takeHumanChanges,
  type BrowserToolName,
} from "./agent-bridge";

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

  // Enquanto uma ferramenta do navegador (act/snapshot/query) roda, o stream já fechou
  // (status "ready"), mas o agente continua trabalhando: conta como ocupado também.
  const busy = status === "submitted" || status === "streaming" || hasPendingTool(messages);
  const activity = busy ? currentActivity(messages) : null;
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
        {/* Avatar vira o orb enquanto o agente trabalha; a animação muda com o tipo de trabalho. */}
        {activity ? (
          <span className="grid size-9 place-items-center rounded-full bg-primary ring-1 ring-secondary">
            <Orb state={activityOf(activity).orb} size={32} />
          </span>
        ) : (
          <span className="grid size-9 place-items-center rounded-full bg-linear-to-br from-brand-500 to-brand-700 text-white shadow-xs-skeuomorphic">
            <Cursor03 className="size-4" />
          </span>
        )}
        <div className="min-w-0">
          <p className="text-md font-semibold text-primary">Agente do painel</p>
          <p className="text-xs text-tertiary">Opera os controles pela ponte do ui-sdk</p>
        </div>
        <BadgeWithDot type="pill-color" color={busy ? "brand" : "success"} size="sm" className="ml-auto">
          {activity ? activityOf(activity).label : "Pronto"}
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
        {/* Entre um passo e outro nada se mexe na tela: o status diz o que o modelo está fazendo. */}
        {(activity === "thinking" || activity === "analyzing") && <AiStatus activity={activity} className="animate-rise px-1" />}
        {error && <p className="surface-inset rounded-xl px-3.5 py-2.5 text-xs text-error-primary">{error.message}</p>}
        <div ref={bottom} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        data-agent-origin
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
      <ServedBy meta={message.metadata as ServedMeta | undefined} />
    </div>
  );
}

function hasPendingTool(messages: UIMessage[]) {
  const last = messages.at(-1);
  return (
    last?.role === "assistant" &&
    last.parts.some((p) => isToolUIPart(p) && (p.state === "input-streaming" || p.state === "input-available"))
  );
}

/** O que o modelo está fazendo agora, a partir da última parte da conversa. */
function currentActivity(messages: UIMessage[]): string {
  const last = messages.at(-1);
  if (!last || last.role === "user") return "thinking";
  const part = last.parts.filter((p) => p.type === "text" || isToolUIPart(p)).at(-1);
  if (!part) return "thinking";
  if (part.type === "text") return "writing";
  if (isToolUIPart(part)) {
    if (part.state === "input-streaming" || part.state === "input-available") return getToolName(part);
    return "analyzing";
  }
  return "thinking";
}

type StepPart = { state: string; input?: unknown; output?: unknown; errorText?: string };

/**
 * Um passo do agente no painel. Rodando: status com orb (e, no act, a checklist ao vivo
 * enquanto o cursor da IA mexe nos controles). Pronto: linha compacta com o resumo,
 * expansível para ver o JSON (o "stream of thought" fica auditável sem poluir).
 */
function AgentStep({ name, part }: { name: string; part: StepPart }) {
  const done = part.state === "output-available" || part.state === "output-error";
  const failed = part.state === "output-error" || (part.output as { ok?: boolean } | undefined)?.ok === false;
  const rawSteps = (part.input as { steps?: { ref: string; action: string; args?: unknown[] }[] } | undefined)?.steps;

  if (!done) {
    return name === "act" ? (
      <ActRunning rawSteps={rawSteps ?? []} />
    ) : (
      <div className="surface-inset animate-rise rounded-xl px-3 py-2.5">
        <AiStatus activity={name} className="text-xs" />
      </div>
    );
  }

  const summary =
    name === "act" && rawSteps
      ? describeSteps(rawSteps)
          .map((s) => `${s.label} → ${s.value}`)
          .join(" · ")
      : name === "snapshot"
        ? "Leu o painel"
        : "Procurou opções no painel";

  return (
    <details className="surface-inset animate-rise group overflow-hidden rounded-xl text-xs">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2">
        {failed ? (
          <AlertCircle className="size-3.5 shrink-0 text-fg-error-primary" />
        ) : (
          <Check className="size-3.5 shrink-0 text-fg-success-primary" />
        )}
        <Badge type="color" color={failed ? "error" : "brand"} size="sm" className="font-mono">
          {name}
        </Badge>
        <span className="truncate text-secondary">{summary}</span>
        <ChevronRight className="ml-auto size-3.5 shrink-0 text-quaternary transition-transform group-open:rotate-90" />
      </summary>
      <pre className="max-h-60 overflow-auto border-t border-secondary/70 px-3 py-2 font-mono text-[11px] text-secondary">
        {JSON.stringify(part.errorText ?? part.output ?? part.input, null, 2)}
      </pre>
    </details>
  );
}

/** Checklist do act: pendente → (orb) ajustando → feito, sincronizada com o cursor da IA. */
function ActRunning({ rawSteps }: { rawSteps: { ref: string; action: string; args?: unknown[] }[] }) {
  const live = useSyncExternalStore(actProgressStore.subscribe, actProgressStore.get, () => null);
  const steps = live?.steps ?? describeSteps(rawSteps);
  const current = live?.current ?? -1;

  return (
    <div className="surface-inset animate-rise space-y-2 rounded-xl px-3 py-2.5 text-xs">
      <AiStatus activity="act" label={`Ajustando ${steps.length} ${steps.length === 1 ? "controle" : "controles"}`} />
      <ol className="space-y-1.5 pl-0.5">
        {steps.map((s, k) => {
          const state = k < current ? "done" : k === current ? "running" : "pending";
          return (
            <li key={k} className={cx("flex items-center gap-2", state === "pending" ? "text-quaternary" : "text-secondary")}>
              <span className="grid size-5 shrink-0 place-items-center">
                {state === "done" ? (
                  <Check className="size-3.5 text-fg-success-primary" />
                ) : state === "running" ? (
                  <Orb state="connecting" size={20} />
                ) : (
                  <span className="size-1.5 rounded-full bg-quaternary" />
                )}
              </span>
              <span className={cx("truncate", state === "running" && "font-medium text-primary")}>
                {s.label} <span className="text-quaternary">→</span> {s.value}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
