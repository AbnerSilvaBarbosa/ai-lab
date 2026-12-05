import "server-only";
import { Annotation, END, Send, START, StateGraph, type LangGraphRunnableConfig } from "@langchain/langgraph";
import type { AIMessage } from "langchain";
import {
  assignGateways, isAmbiguous, NF_CLASSIFY_SCHEMA, NF_CLASSIFY_SYSTEM, nfClassifyPrompt, parseCsv, toFinalCsv, validateRows,
  type Gateway, type NfLine, type NfRow,
} from "@/core/bench/nf";
import type { BenchImpl, NfRejected, Usage } from "@/core/bench/types";
import { chatModel, sumUsage } from "./model";

// Nível 6: StateGraph com estado tipado. ler → validar → aresta condicional: com linhas ambíguas,
// um Send por linha para "classificar" (fan-out em paralelo); sem elas, direto para gerar-csv.
// Os reducers juntam o que cada classificação devolve (gateway, tokens, chamadas).

const sumU = (a: Usage, b: Usage) => ({ input: a.input + b.input, output: a.output + b.output });

export const NfState = Annotation.Root({
  csv: Annotation<string>,
  rows: Annotation<NfRow[]>,
  valid: Annotation<NfLine[]>,
  rejected: Annotation<NfRejected[]>,
  /** Só no fan-out: a linha que este "classificar" recebe pelo Send. */
  line: Annotation<NfLine | undefined>,
  decided: Annotation<Record<string, Gateway>>({ reducer: (a, b) => ({ ...a, ...b }), default: () => ({}) }),
  motivos: Annotation<Record<string, string>>({ reducer: (a, b) => ({ ...a, ...b }), default: () => ({}) }),
  llmCalls: Annotation<number>({ reducer: (a, b) => a + b, default: () => 0 }),
  usage: Annotation<Usage>({ reducer: sumU, default: () => ({ input: 0, output: 0 }) }),
  steps: Annotation<string[]>({ reducer: (a, b) => [...a, ...b], default: () => [] }),
  out: Annotation<string>,
});
type S = typeof NfState.State;
/** O modelo vai na config (configurable.model), não no estado: o estado vai inteiro para o checkpoint no nível 7. */
type Cfg = LangGraphRunnableConfig;

export const ler = (s: S) => ({ rows: parseCsv(s.csv), steps: ["ler"] });
export const validar = (s: S) => ({ ...validateRows(s.rows), steps: ["validar"] });

/** Aresta condicional: um Send por linha ambígua, ou segue sem LLM para `next`. */
export const fanOut = (next: string) => (s: S) => {
  const ambiguous = s.valid.filter(isAmbiguous);
  return ambiguous.length ? ambiguous.map((line) => new Send("classificar", { ...s, line })) : next;
};

export async function classificar(s: S, config: Cfg) {
  const l = s.line!;
  const extractor = chatModel(config.configurable?.model as string).withStructuredOutput(NF_CLASSIFY_SCHEMA, { name: "gateway", includeRaw: true });
  const { raw, parsed } = await extractor.invoke(
    [
      { role: "system", content: NF_CLASSIFY_SYSTEM },
      { role: "user", content: nfClassifyPrompt(l) },
    ],
    { signal: config.signal },
  );
  if (!parsed) throw new Error(`linha ${l.id}: o modelo não devolveu um gateway válido`);
  return { decided: { [l.id]: parsed.gateway }, motivos: { [l.id]: parsed.motivo }, llmCalls: 1, usage: sumUsage([raw as AIMessage]), steps: ["classificar"] };
}

export const gerarCsv = (s: S) => ({ out: toFinalCsv(assignGateways(s.valid, s.decided)), steps: ["gerar-csv"] });

/** "classificar, classificar, classificar" → "classificar ×3" no trace. */
export const collapse = (steps: string[]) =>
  steps.filter((x, i) => x !== steps[i - 1]).map((x) => (steps.filter((y) => y === x).length > 1 ? `${x} ×${steps.filter((y) => y === x).length}` : x));

const graph = new StateGraph(NfState)
  .addNode("ler", ler)
  .addNode("validar", validar)
  .addNode("classificar", classificar)
  .addNode("gerar-csv", gerarCsv)
  .addEdge(START, "ler")
  .addEdge("ler", "validar")
  .addConditionalEdges("validar", fanOut("gerar-csv"), ["classificar", "gerar-csv"])
  .addEdge("classificar", "gerar-csv")
  .addEdge("gerar-csv", END)
  .compile();

export const l6: BenchImpl["l6"] = async ({ model, csv, signal }) => {
  const s = await graph.invoke({ csv }, { configurable: { model }, signal });
  return { csv: s.out, rejected: s.rejected, llmCalls: s.llmCalls, usage: s.usage, steps: collapse(s.steps) };
};
