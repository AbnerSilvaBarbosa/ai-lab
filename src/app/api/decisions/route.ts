import { after } from "next/server";
import { isDecisionEngine } from "@/core/decisions/catalog";
import { saveDecision } from "@/core/decisions/store";
import { TRIAGE_ITEMS, TRIAGE_QUESTIONS, stateOf } from "@/core/decisions/triage";
import { decide } from "@/engines/decide";

// Uma decisão: { engine, itemId } (mensagem do conjunto, com gabarito) ou { engine, texto } (livre).
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    engine?: string;
    itemId?: string;
    texto?: string;
    curso?: string;
    runId?: string;
    model?: string;
    /** Chamada de aquecimento da corrida: não grava. */
    warmup?: boolean;
  };
  if (!isDecisionEngine(body.engine)) return Response.json({ error: "engine inválido" }, { status: 400 });

  const item = body.itemId ? TRIAGE_ITEMS.find((i) => i.id === body.itemId) : undefined;
  const texto = item?.texto ?? body.texto?.trim().slice(0, 8000);
  if (!texto) return Response.json({ error: "Informe itemId ou texto" }, { status: 400 });

  const run = await decide(body.engine, stateOf({ curso: item?.curso ?? body.curso ?? "", texto }), TRIAGE_QUESTIONS, {
    model: body.model,
    signal: req.signal,
  });

  // Grava depois de responder: não entra no tempo medido.
  if (!body.warmup) after(() => saveDecision(run, { runId: body.runId ?? "avulsa", itemId: item?.id ?? "livre", gold: item?.gold }));
  return Response.json(run);
}
