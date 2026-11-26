"use client";

import { createAgent, type AgentAction } from "@ui-sdk/react/agent";
import { elementOf } from "@ui-sdk/react/observe";
import { agentCursor } from "./agent-cursor";

/*
 * Ponte de agente do ui-sdk (uma por página, criada no navegador).
 * - snapshot/act/query: o MODELO lê e opera os componentes ui-sdk da tela.
 * - subscribe: avisamos o modelo do que a PESSOA mudou à mão entre um turno e outro.
 * - allow: roda antes de CADA passo do act. Usamos esse momento para levar o cursor
 *   da IA até o controle e "clicar"; só depois o passo roda e o valor muda.
 */
type Agent = ReturnType<typeof createAgent>;

const ALLOWED = ["setValue", "setChecked", "toggle", "expect"];

let agent: Agent | undefined;
const humanChanges: string[] = [];

export function getAgent(): Agent {
  if (!agent) {
    agent = createAgent({
      // O agente pode mudar valores e alternar o switch. Nada de apertar botões arbitrários.
      allow: async (step, { signal }) => {
        if (!ALLOWED.includes(step.action)) return false;
        if (step.action !== "expect" && !signal.aborted) await showStep(step);
        return !signal.aborted;
      },
    });
    // Em desenvolvimento, `window.__agent` permite testar a ponte pelo console do navegador.
    if (process.env.NODE_ENV !== "production") (window as unknown as { __agent: Agent }).__agent = agent;
    agent.subscribe((change) => {
      if (change.source === "agent") return;
      humanChanges.push(`${change.label ?? change.ref}: ${fmt(change.previous)} -> ${fmt(change.value)}`);
    });
  }
  return agent;
}

/** Retira (e limpa) as mudanças manuais acumuladas, para mandar junto da próxima mensagem. */
export function takeHumanChanges(): string | undefined {
  if (!humanChanges.length) return undefined;
  const lines = humanChanges.splice(0);
  return `Desde a sua última resposta, a pessoa mudou no painel:\n- ${lines.join("\n- ")}`;
}

/* ------------------------------------------------------------------ Progresso do act
   Lista legível dos passos ("Tipo de gráfico → Barras") e qual está rodando,
   para o chat mostrar uma checklist ao vivo enquanto o cursor trabalha. */

export type ActStep = { label: string; value: string };
export type ActProgress = { steps: ActStep[]; current: number };

let progress: ActProgress | null = null;
const progressListeners = new Set<() => void>();
function setProgress(p: ActProgress | null) {
  progress = p;
  progressListeners.forEach((l) => l());
}
export const actProgressStore = {
  subscribe(l: () => void) {
    progressListeners.add(l);
    return () => progressListeners.delete(l);
  },
  get: () => progress,
};

type Component = ReturnType<Agent["snapshot"]>[number];

function findComponent(ref: string): Component | undefined {
  const all = getAgent().snapshot();
  const norm = (s?: string) => s?.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  return all.find((c) => c.ref === ref) ?? all.find((c) => norm(c.label) === norm(ref));
}

/** "Barras" em vez de "bar"; "ligado" em vez de true. */
function describeValue(c: Component | undefined, action: string, args: unknown[] = []) {
  if (action === "toggle") return "alternar";
  const v = args[0];
  if (typeof v === "boolean") return v ? "ligado" : "desligado";
  return c?.items?.find((i) => i.value === v)?.label ?? String(v ?? action);
}

export function describeSteps(steps: { ref: string; action: string; args?: unknown[] }[]): ActStep[] {
  return steps.map((s) => {
    const c = findComponent(s.ref);
    return { label: c?.label ?? s.ref, value: describeValue(c, s.action, s.args) };
  });
}

/** Elemento para onde o cursor aponta: a opção exata no segmented, o gatilho no select. */
function targetOf(step: AgentAction, value: string): HTMLElement | null {
  let root: HTMLElement;
  try {
    root = elementOf(step.ref);
  } catch {
    return null;
  }
  if (step.component.includes("segmented")) {
    const items = root.querySelectorAll<HTMLElement>('[data-slot="segmented-control-item"]');
    const hit = [...items].find((el) => el.textContent?.trim() === value);
    if (hit) return hit;
  }
  if (step.component.includes("select")) {
    const scope = root.closest(".flex-col") ?? root.parentElement;
    const trigger = scope?.querySelector<HTMLElement>('[data-slot="select-trigger"]');
    if (trigger) return trigger;
  }
  return root;
}

async function showStep(step: AgentAction) {
  const c = findComponent(step.ref);
  const value = describeValue(c, step.action, step.args);
  const label = step.label ?? c?.label ?? step.ref;
  if (progress) {
    const from = progress.current;
    const i = progress.steps.findIndex((s, k) => k > from && s.label === label);
    setProgress({ ...progress, current: i >= 0 ? i : from + 1 });
  }
  const el = targetOf(step, value);
  if (!el) return;
  await agentCursor.pointAt(el, `${label} → ${value}`);
  await agentCursor.click();
}

/* ------------------------------------------------------------------ Ferramentas */

export type BrowserToolName = "snapshot" | "act" | "query";
export const BROWSER_TOOLS = new Set<string>(["snapshot", "act", "query"]);

export async function runBrowserTool(name: BrowserToolName, input: unknown, signal?: AbortSignal) {
  const a = getAgent();
  if (name === "snapshot") return a.snapshot();
  if (name === "query") return a.query(input as never);

  const steps = (input as { steps?: { ref: string; action: string; args?: unknown[] }[] })?.steps ?? [];
  setProgress({ steps: describeSteps(steps), current: -1 });
  try {
    return await a.act(input as never, { signal });
  } finally {
    agentCursor.hide();
    setProgress(null);
  }
}

function fmt(v: unknown) {
  return typeof v === "string" ? v : JSON.stringify(v);
}
