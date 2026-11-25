"use client";

import { createAgent } from "@ui-sdk/react/agent";

/*
 * Ponte de agente do ui-sdk (uma por página, criada no navegador).
 * - snapshot/act/query: o MODELO lê e opera os componentes ui-sdk da tela.
 * - subscribe: avisamos o modelo do que a PESSOA mudou à mão entre um turno e outro.
 */
type Agent = ReturnType<typeof createAgent>;

let agent: Agent | undefined;
const humanChanges: string[] = [];

export function getAgent(): Agent {
  if (!agent) {
    agent = createAgent({
      // O agente pode mudar valores e alternar o switch. Nada de apertar botões arbitrários.
      allow: ({ action }) => ["setValue", "setChecked", "toggle", "expect"].includes(action),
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

export type BrowserToolName = "snapshot" | "act" | "query";
export const BROWSER_TOOLS = new Set<string>(["snapshot", "act", "query"]);

export async function runBrowserTool(name: BrowserToolName, input: unknown, signal?: AbortSignal) {
  const a = getAgent();
  if (name === "snapshot") return a.snapshot();
  if (name === "query") return a.query(input as never);
  return a.act(input as never, { signal });
}

function fmt(v: unknown) {
  return typeof v === "string" ? v : JSON.stringify(v);
}
