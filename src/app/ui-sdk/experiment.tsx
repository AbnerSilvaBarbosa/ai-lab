"use client";

import { useState } from "react";
import { BadgeWithDot } from "@/components/base/badges/badges";
import { AgentChat } from "@/components/ui-sdk/agent-chat";
import { AgentCursor } from "@/components/ui-sdk/agent-cursor";
import { Dashboard } from "@/components/ui-sdk/dashboard";
import { DEFAULT_DASHBOARD, type DashboardState } from "@/core/dashboard/spec";

export function UiSdkExperiment() {
  const [state, setState] = useState<DashboardState>(DEFAULT_DASHBOARD);

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-[1400px] flex-1 flex-col gap-4 p-3 pt-(--header-h) lg:flex-row">
      <section className="min-h-0 flex-1 overflow-y-auto rounded-2xl px-1 pb-4 lg:px-3">
        <div className="flex flex-wrap items-end justify-between gap-3 pt-3 pb-5">
          <div>
            <h1 className="text-display-xs font-semibold tracking-tight text-primary">Painel da Escola Online</h1>
            <p className="mt-1 text-md text-tertiary">
              Controles feitos com ui-sdk. O agente do chat lê e mexe neles pela ponte{" "}
              <code className="rounded-md bg-brand-primary_alt px-1.5 py-0.5 font-mono text-sm text-brand-secondary">
                createAgent
              </code>
              .
            </p>
          </div>
          <BadgeWithDot type="modern" color="success" size="md">
            ClickHouse ao vivo
          </BadgeWithDot>
        </div>
        <Dashboard state={state} onChange={(patch) => setState((s) => ({ ...s, ...patch }))} />
      </section>

      <aside className="glass-strong flex h-[60vh] flex-col overflow-hidden rounded-2xl lg:sticky lg:top-0 lg:h-auto lg:w-[420px]">
        <AgentChat />
      </aside>
      <AgentCursor />
    </div>
  );
}
