import "server-only";
import { Annotation, END, type LangGraphRunnableConfig, Send, START, StateGraph } from "@langchain/langgraph";
import type { AIMessage } from "langchain";
import { checkEmail, combineReview, MAX_CYCLES, REVIEW_SCHEMA, REVIEW_SYSTEM, reviewPrompt, TONS, WRITER_SYSTEM, writerPrompt, type Tom } from "@/core/bench/emails";
import type { BenchImpl, EmailBrief, L8Email, Usage } from "@/core/bench/types";
import { chatModel, sumUsage } from "./model";

// Nível 8: StateGraph. Send faz o fan-out (um nó "gerar" por tom pendente, em paralelo no mesmo superstep),
// o nó "revisar" roda uma vez depois de todos (fan-in) e a aresta condicional volta para "gerar" só com os
// reprovados. Reducers no estado juntam o que vem dos ramos paralelos.
const add = (a: number, b: number) => a + b;
const State = Annotation.Root({
  brief: Annotation<EmailBrief>,
  drafts: Annotation<Partial<Record<Tom, string>>>({ reducer: (a, b) => ({ ...a, ...b }), default: () => ({}) }),
  emails: Annotation<Partial<Record<Tom, L8Email>>>({ reducer: (a, b) => ({ ...a, ...b }), default: () => ({}) }),
  cycles: Annotation<number>({ reducer: add, default: () => 0 }),
  llmCalls: Annotation<number>({ reducer: add, default: () => 0 }),
  usage: Annotation<Usage>({ reducer: (a, b) => ({ input: a.input + b.input, output: a.output + b.output }), default: () => ({ input: 0, output: 0 }) }),
});
type S = typeof State.State;
type GerarInput = { brief: EmailBrief; tom: Tom; prev?: L8Email };

const modelOf = (config: LangGraphRunnableConfig) => chatModel(config.configurable?.model as string);
const pending = (s: S) => TONS.filter((t) => !s.emails[t]?.aprovado);

// Um Send por tom ainda não aprovado: cada ramo recebe só o que precisa.
const fanOut = (s: S) => pending(s).map((tom) => new Send("gerar", { brief: s.brief, tom, prev: s.emails[tom] } satisfies GerarInput));

async function gerar(input: GerarInput, config: LangGraphRunnableConfig) {
  const msg = await modelOf(config).invoke(
    [
      { role: "system", content: WRITER_SYSTEM },
      { role: "user", content: writerPrompt(input.brief, input.tom, input.prev?.feedback, input.prev?.texto) },
    ],
    { signal: config.signal },
  );
  return { drafts: { [input.tom]: msg.text.trim() }, llmCalls: 1, usage: sumUsage([msg]) };
}

async function revisar(s: S, config: LangGraphRunnableConfig) {
  const reviewer = modelOf(config).withStructuredOutput(REVIEW_SCHEMA, { name: "revisao", includeRaw: true });
  const reviewed = await Promise.all(
    pending(s).map(async (tom) => {
      const texto = s.drafts[tom] ?? "";
      // Se o JSON falhar, parsed vem null: conta como reprovado (sem retry, igual nos três).
      const { raw, parsed } = await reviewer.invoke(
        [
          { role: "system", content: REVIEW_SYSTEM },
          { role: "user", content: reviewPrompt(s.brief, tom, texto) },
        ],
        { signal: config.signal },
      );
      return { email: { tom, texto, ...combineReview(checkEmail(texto, s.brief), parsed) }, raw: raw as AIMessage };
    }),
  );
  return {
    emails: Object.fromEntries(reviewed.map((r) => [r.email.tom, r.email])),
    cycles: 1,
    llmCalls: reviewed.length,
    usage: sumUsage(reviewed.map((r) => r.raw)),
  };
}

const graph = new StateGraph(State)
  .addNode("gerar", gerar)
  .addNode("revisar", revisar)
  .addConditionalEdges(START, fanOut, ["gerar"])
  .addEdge("gerar", "revisar")
  .addConditionalEdges("revisar", (s) => (s.cycles >= MAX_CYCLES || !pending(s).length ? END : fanOut(s)), ["gerar", END])
  .compile();

export const l8: BenchImpl["l8"] = async ({ model, brief, signal }) => {
  const s = await graph.invoke({ brief }, { configurable: { model }, signal });
  return { emails: TONS.map((t) => s.emails[t]!), cycles: s.cycles, llmCalls: s.llmCalls, usage: s.usage };
};
