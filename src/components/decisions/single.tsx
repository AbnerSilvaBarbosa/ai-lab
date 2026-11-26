"use client";

import { Zap } from "@untitledui/icons";
import { useRef, useState } from "react";
import { DECISION_ENGINES, type DecisionEngineId } from "@/core/decisions/catalog";
import { TRIAGE_ITEMS } from "@/core/decisions/triage";
import type { DecisionRun, EngineStatus } from "@/core/decisions/types";
import { getSettings } from "@/lib/settings-store";
import { btn } from "./race";
import { DecisionGrid, type CellState } from "./shared";

/*
 * Uma mensagem, todos os motores ao mesmo tempo, lado a lado. Escolha uma do conjunto (com
 * gabarito) ou escreva a sua.
 */
export function Single({ status }: { status: EngineStatus[] | null }) {
  const engines = DECISION_ENGINES.map((e) => e.id).filter((id) => status?.find((s) => s.id === id)?.online);
  const [itemId, setItemId] = useState(TRIAGE_ITEMS[0].id);
  const [texto, setTexto] = useState(TRIAGE_ITEMS[0].texto);
  const [cells, setCells] = useState<Partial<Record<DecisionEngineId, CellState>>>({});
  const [gold, setGold] = useState<Record<string, string> | undefined>();
  const abort = useRef<AbortController | null>(null);
  const item = TRIAGE_ITEMS.find((i) => i.id === itemId);
  const fromSet = item && item.texto === texto.trim();

  function run() {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setGold(fromSet ? item!.gold : undefined);
    const model = getSettings().model;
    setCells(Object.fromEntries(engines.map((e) => [e, { status: "running", startedAt: performance.now() }])));
    for (const e of engines) {
      fetch("/api/decisions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(fromSet ? { engine: e, itemId, model } : { engine: e, texto, curso: item?.curso, model }),
        signal: ctrl.signal,
      })
        .then((r) => r.json() as Promise<DecisionRun>)
        .catch((err) => ({ engine: e, model: "", ok: false, ms: 0, answers: {}, error: String(err) }) as DecisionRun)
        .then((r) => !ctrl.signal.aborted && setCells((c) => ({ ...c, [e]: { status: "done", run: r } })));
    }
  }

  return (
    <div className="space-y-4">
      <section className="surface space-y-3 rounded-2xl px-5 py-4">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-tertiary">Mensagem do conjunto (com gabarito)</span>
          <select
            value={itemId}
            onChange={(e) => {
              setItemId(e.target.value);
              setTexto(TRIAGE_ITEMS.find((i) => i.id === e.target.value)!.texto);
            }}
            className="w-full rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2"
          >
            {TRIAGE_ITEMS.map((i) => (
              <option key={i.id} value={i.id}>
                {i.id} · {i.texto.slice(0, 90)}
                {i.texto.length > 90 ? "…" : ""}
                {i.ambigua ? " (ambígua)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-tertiary">
            Texto que os motores recebem {fromSet ? "· do conjunto" : "· editado: sem gabarito"}
          </span>
          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            rows={3}
            className="w-full resize-y rounded-lg bg-primary px-3 py-2 text-sm text-primary shadow-xs ring-1 ring-primary outline-brand ring-inset focus-visible:outline-2"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={run} disabled={!engines.length || !texto.trim()} className={btn("primary")}>
            <Zap className="size-4" /> Decidir com todos
          </button>
          <p className="text-xs text-quaternary">
            Os motores rodam ao mesmo tempo; o cronômetro de cada coluna para quando a resposta chega.
          </p>
        </div>
      </section>
      {Object.keys(cells).length > 0 && <DecisionGrid engines={engines} cells={cells} gold={gold} />}
    </div>
  );
}
