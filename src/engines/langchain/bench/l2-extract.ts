import "server-only";
import { L2_SYSTEM, l2Prompt, SALE_SCHEMA } from "@/core/bench/sales";
import type { AIMessage } from "langchain";
import type { BenchImpl } from "@/core/bench/types";
import { chatModel, sumUsage } from "./model";

// Nível 2: withStructuredOutput valida com o schema Zod. Com includeRaw, um JSON inválido volta
// como parsed: null (sem exceção) e ainda dá para ler os tokens; o laço de retry é nosso.
// (O createAgent com toolStrategy refaz sozinho, mas troca JSON schema por tool calling.)
export const l2: BenchImpl["l2"] = async ({ model, line, signal }) => {
  const extractor = chatModel(model).withStructuredOutput(SALE_SCHEMA, { name: "venda", includeRaw: true });
  const raws: AIMessage[] = [];
  for (let attempt = 1; ; attempt++) {
    const { raw, parsed } = await extractor.invoke(
      [
        { role: "system", content: L2_SYSTEM },
        { role: "user", content: l2Prompt(line) },
      ],
      { signal },
    );
    raws.push(raw as AIMessage);
    if (parsed || attempt >= 3) return { data: parsed, usage: sumUsage(raws), attempts: attempt };
  }
};
