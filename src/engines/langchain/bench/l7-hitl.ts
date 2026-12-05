import "server-only";
import { Command, END, interrupt, START, StateGraph } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { benchPool } from "@/core/bench/db";
import { isAmbiguous, type Gateway } from "@/core/bench/nf";
import type { BenchImpl, NfDecision, NfPending } from "@/core/bench/types";
import { classificar, fanOut, gerarCsv, ler, NfState, validar } from "./l6-workflow";

// Nível 7: o grafo do nível 6 com um nó "aprovar" que chama interrupt(). O PostgresSaver grava um
// checkpoint por passo (thread_id = runId); Command({ resume }) num grafo recompilado, com um saver
// novo, continua do último checkpoint. O nó interrompido roda de novo do começo ao retomar,
// e o interrupt() então devolve o que o humano mandou.

async function aprovar(s: typeof NfState.State) {
  const pending: NfPending[] = s.valid.filter(isAmbiguous).map((l) => ({ id: l.id, gateway: s.decided[l.id], motivo: s.motivos[l.id] }));
  const { decisions } = interrupt<{ pending: NfPending[] }, { decisions: NfDecision[] }>({ pending });
  return { decided: Object.fromEntries(decisions.map((d) => [d.id, d.gateway as Gateway])), steps: ["aprovar"] };
}

/** Grafo e checkpointer novos a cada chamada: o único estado que sobrevive é o do Postgres (schema "l7"). */
async function freshGraph() {
  const checkpointer = new PostgresSaver(benchPool(), undefined, { schema: "l7" });
  await checkpointer.setup();
  return new StateGraph(NfState)
    .addNode("ler", ler)
    .addNode("validar", validar)
    .addNode("classificar", classificar)
    .addNode("aprovar", aprovar)
    .addNode("gerar-csv", gerarCsv)
    .addEdge(START, "ler")
    .addEdge("ler", "validar")
    .addConditionalEdges("validar", fanOut("aprovar"), ["classificar", "aprovar"])
    .addEdge("classificar", "aprovar")
    .addEdge("aprovar", "gerar-csv")
    .addEdge("gerar-csv", END)
    .compile({ checkpointer });
}

export const l7: BenchImpl["l7"] = {
  async start({ model, csv, runId, signal }) {
    const graph = await freshGraph();
    const config = { configurable: { thread_id: runId, model }, signal };
    await graph.invoke({ csv }, config);
    const snap = await graph.getState(config);
    const paused = snap.tasks.flatMap((t) => t.interrupts).map((i) => i.value as { pending: NfPending[] });
    if (!paused[0]) throw new Error("esperava a pausa, o grafo terminou sem interrupt");
    return { pending: paused[0].pending, usage: snap.values.usage };
  },

  async resume({ model, runId, decisions, signal }) {
    const graph = await freshGraph();
    const s = await graph.invoke(new Command({ resume: { decisions } }), { configurable: { thread_id: runId, model }, signal });
    return { csv: s.out, rejected: s.rejected, usage: { input: 0, output: 0 } };
  },
};
