"use client";

import {
  ComposerPrimitive,
  ErrorPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  type ToolCallMessagePartProps,
  useAuiState,
} from "@assistant-ui/react";
import { MarkdownTextPrimitive } from "@assistant-ui/react-markdown";
import { BarChart10, Clock, LineChartUp03, Send01, Stars02, StopCircle, Table, Zap } from "@untitledui/icons";
import remarkGfm from "remark-gfm";
import { styles as buttonStyles } from "@/components/base/buttons/button";
import { AiStatus, Orb, activityOf } from "@/components/ai/ai-status";
import { ServedBy, type ServedMeta } from "@/components/ai/served-by";
import { FeaturedIcon } from "@/components/foundations/featured-icon/featured-icon";
import { ToolView } from "@/components/genui/tool-view";
import { SUGGESTIONS } from "@/lib/suggestions";
import { cx } from "@/utils/cx";

/*
 * Thread montada com as PRIMITIVAS do assistant-ui e o visual do Untitled UI.
 * A generative UI está em `tools.Fallback`: todo tool-call vira <ToolView>,
 * o mesmo componente usado no experimento ui-sdk.
 */

// Os botões do composer são primitivas do assistant-ui; usamos as classes do Button do Untitled UI.
const btn = (color: "primary" | "secondary") =>
  cx(buttonStyles.common.root, buttonStyles.sizes.md.root, buttonStyles.colors[color].root, "pressable gap-1.5");

const SUGGESTION_ICONS = [Zap, LineChartUp03, Table, BarChart10, Clock, Stars02];

function ToolRenderer(props: ToolCallMessagePartProps) {
  const { toolName, args, result, isError, status } = props;
  const loading = result === undefined && status.type === "running";
  return (
    <div className="my-3">
      <ToolView
        toolName={toolName}
        status={isError ? "error" : loading ? "loading" : "done"}
        input={args}
        output={result}
        errorText={isError ? (typeof result === "string" ? result : JSON.stringify(result)) : undefined}
      />
    </div>
  );
}

function MarkdownText() {
  return <MarkdownTextPrimitive className="prose-chat text-md leading-relaxed" remarkPlugins={[remarkGfm]} />;
}

function UserMessage() {
  return (
    <MessagePrimitive.Root className="animate-rise flex justify-end py-3">
      <div className="max-w-[80%] rounded-2xl rounded-br-md bg-linear-to-br from-brand-500 to-brand-700 px-4 py-2.5 text-md text-white shadow-lg shadow-brand-600/20">
        <MessagePrimitive.Parts />
      </div>
    </MessagePrimitive.Root>
  );
}

/* ------------------------------------------------------------------ Estados de carregamento
   O que está acontecendo AGORA, lido da última parte da mensagem:
   nada ainda → lendo o pedido; ferramenta rodando → o nome dela; ferramenta pronta e
   nada novo → analisando; texto chegando → escrevendo (o próprio texto é o indicador). */
type PartLike = { type: string; toolName?: string; result?: unknown };

function activityOfParts(parts: readonly PartLike[]): string {
  const last = parts.filter((p) => p.type === "text" || p.type === "tool-call").at(-1);
  if (!last) return "thinking";
  if (last.type === "text") return "writing";
  return last.result === undefined ? (last.toolName ?? "thinking") : "analyzing";
}

function useMessageActivity() {
  const running = useAuiState((s) => (s.message as { status?: { type: string } }).status?.type === "running");
  const activity = useAuiState((s) => activityOfParts(s.message.parts as readonly PartLike[]));
  return running ? activity : null;
}

/** Avatar do assistente: vira o orb enquanto a resposta está sendo feita. */
function AssistantAvatar({ activity }: { activity: string | null }) {
  return (
    <span className="glass mt-0.5 grid size-8 shrink-0 place-items-center rounded-full text-brand-secondary">
      {activity ? <Orb state={activityOf(activity).orb} size={20} /> : <Stars02 className="size-4" />}
    </span>
  );
}

/** Resposta ainda não começou (só a mensagem da pessoa na tela). */
function PendingReply() {
  const waiting = useAuiState((s) => s.thread.isRunning && s.thread.messages.at(-1)?.role === "user");
  if (!waiting) return null;
  return (
    <div className="animate-rise flex gap-3 py-3">
      <AssistantAvatar activity="thinking" />
      <AiStatus activity="thinking" orb={false} className="pt-1.5" />
    </div>
  );
}

function AssistantMessage() {
  const activity = useMessageActivity();
  // Os metadados que a rota devolve (messageMetadata do AI SDK) chegam em `metadata.custom`.
  const served = useAuiState((s) => (s.message.metadata as { custom?: ServedMeta } | undefined)?.custom);
  return (
    <MessagePrimitive.Root className="animate-rise flex gap-3 py-3">
      <AssistantAvatar activity={activity} />
      <div className="min-w-0 flex-1">
        <MessagePrimitive.Parts components={{ Text: MarkdownText, tools: { Fallback: ToolRenderer } }} />
        {(activity === "thinking" || activity === "analyzing") && (
          <AiStatus activity={activity} orb={false} className="animate-rise pt-1.5 pb-1" />
        )}
        <ServedBy meta={served} className="pt-1.5" />
        <MessagePrimitive.Error>
          <ErrorPrimitive.Root className="surface mt-2 rounded-xl px-4 py-3 text-sm text-error-primary">
            <ErrorPrimitive.Message />
          </ErrorPrimitive.Root>
        </MessagePrimitive.Error>
      </div>
    </MessagePrimitive.Root>
  );
}

export function Thread() {
  return (
    <ThreadPrimitive.Root className="flex h-full flex-col">
      <ThreadPrimitive.Viewport className="flex-1 overflow-y-auto px-4">
        <div className="mx-auto w-full max-w-3xl pt-(--header-h) pb-4">
          <ThreadPrimitive.Empty>
            <div className="animate-rise flex flex-col items-center pt-10 pb-6 text-center">
              <FeaturedIcon icon={Stars02} color="brand" theme="gradient" size="lg" />
              <h1 className="mt-5 text-display-sm font-semibold tracking-tight text-primary">
                Pergunte aos dados da Escola Online
              </h1>
              <p className="mt-2 max-w-lg text-md text-tertiary">
                O modelo consulta o ClickHouse e escolhe o componente certo para responder: gráfico, indicadores ou tabela.
              </p>
            </div>
            <div className="stagger grid gap-3 sm:grid-cols-2">
              {SUGGESTIONS.map((s, i) => {
                const Icon = SUGGESTION_ICONS[i % SUGGESTION_ICONS.length];
                return (
                  <ThreadPrimitive.Suggestion
                    key={s}
                    prompt={s}
                    send
                    className="glass pressable group flex items-start gap-3 rounded-2xl p-4 text-left"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-primary_alt text-brand-secondary ring-1 ring-brand ring-inset">
                      <Icon className="size-4" />
                    </span>
                    <span className="text-sm font-medium text-secondary group-hover:text-primary">{s}</span>
                  </ThreadPrimitive.Suggestion>
                );
              })}
            </div>
          </ThreadPrimitive.Empty>
          <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
          <PendingReply />
        </div>
      </ThreadPrimitive.Viewport>

      <div className="px-4 pt-2 pb-4">
        <ComposerPrimitive.Root className="glass-strong mx-auto flex w-full max-w-3xl items-end gap-2 rounded-2xl p-2 pl-4 transition focus-within:ring-2 focus-within:ring-brand">
          <ComposerPrimitive.Input
            placeholder="Ex.: qual categoria mais cresceu este ano?"
            className="max-h-40 flex-1 resize-none bg-transparent py-2.5 text-md text-primary outline-none placeholder:text-placeholder"
          />
          <ThreadPrimitive.If running={false}>
            <ComposerPrimitive.Send className={btn("primary")}>
              <Send01 data-icon />
              Enviar
            </ComposerPrimitive.Send>
          </ThreadPrimitive.If>
          <ThreadPrimitive.If running>
            <ComposerPrimitive.Cancel className={btn("secondary")}>
              <StopCircle data-icon />
              Parar
            </ComposerPrimitive.Cancel>
          </ThreadPrimitive.If>
        </ComposerPrimitive.Root>
        <p className="mt-2 text-center text-xs text-quaternary">
          assistant-ui + Vercel AI SDK · os números vêm do ClickHouse, não do modelo
        </p>
      </div>
    </ThreadPrimitive.Root>
  );
}
