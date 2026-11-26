"use client";

import { XClose } from "@untitledui/icons";
import { useState } from "react";
import { Dialog, Heading, Modal, ModalOverlay } from "react-aria-components";
import type { DecisionEngineId } from "@/core/decisions/catalog";
import { TRIAGE_LABELS, TRIAGE_QUESTIONS, optionLabel } from "@/core/decisions/triage";
import type { DecisionItem } from "@/core/decisions/types";
import { DecisionGrid, type CellState } from "./shared";

/** Uma mensagem da corrida: o texto, o gabarito e como cada motor decidiu cada pergunta. */
export function ItemDrawer({
  item,
  engines,
  cells,
  onClose,
}: {
  item: DecisionItem | null;
  engines: DecisionEngineId[];
  cells: Partial<Record<string, CellState>>;
  onClose: () => void;
}) {
  // Mantém a última mensagem durante a animação de saída.
  const [shown, setShown] = useState(item);
  if (item && item !== shown) setShown(item);

  return (
    <ModalOverlay
      isOpen={!!item}
      onOpenChange={(o) => !o && onClose()}
      isDismissable
      className="obs-overlay fixed inset-0 z-50 bg-black/25 backdrop-blur-[2px]"
    >
      <Modal className="obs-drawer glass-strong fixed inset-y-2 right-2 flex w-[min(880px,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl outline-hidden">
        <Dialog aria-label="Como cada motor decidiu" className="flex min-h-0 flex-1 flex-col outline-hidden">
          {shown && (
            <>
              <header className="flex items-start gap-3 border-b border-secondary/70 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-quaternary">
                    {shown.id} · {shown.curso}
                    {shown.ambigua && (
                      <span className="ml-2 rounded-full bg-secondary_alt px-2 py-0.5 font-medium text-tertiary" title="Até uma pessoa hesitaria aqui">
                        ambígua
                      </span>
                    )}
                  </p>
                  <Heading slot="title" className="mt-1.5 text-md font-semibold text-primary">
                    “{shown.texto}”
                  </Heading>
                  <dl className="mt-3 flex flex-wrap gap-1.5 text-xs">
                    {Object.entries(TRIAGE_QUESTIONS).map(([qid, q]) => (
                      <div key={qid} className="rounded-lg bg-secondary_alt px-2.5 py-1">
                        <dt className="inline text-quaternary">{TRIAGE_LABELS[qid]}: </dt>
                        <dd className="inline font-semibold text-secondary">{optionLabel(q, shown.gold[qid])}</dd>
                      </div>
                    ))}
                    <span className="self-center text-quaternary">← gabarito</span>
                  </dl>
                </div>
                <button
                  onClick={onClose}
                  aria-label="Fechar"
                  className="grid size-9 shrink-0 place-items-center rounded-lg text-quaternary outline-brand transition-colors hover:bg-primary_hover hover:text-secondary focus-visible:outline-2"
                >
                  <XClose className="size-5" />
                </button>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                <DecisionGrid engines={engines} cells={cells} gold={shown.gold} />
              </div>
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
