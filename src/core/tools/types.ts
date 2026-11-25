import type { z } from "zod";

/*
 * Definição de ferramenta NEUTRA (não depende de AI SDK, LangChain etc.).
 * Cada engine em src/engines/* converte isto para o formato da sua biblioteca.
 */

export type JsonSchema = Record<string, unknown>;

export type ToolSchema =
  | { kind: "zod"; schema: z.ZodType }
  | { kind: "json"; schema: JsonSchema };

export type ToolDef<I = unknown, O = unknown> = {
  name: string;
  description: string;
  input: ToolSchema;
  /**
   * Roda no servidor. Sem `execute` = ferramenta do NAVEGADOR:
   * o engine só repassa a chamada ao front, que executa e devolve o resultado.
   */
  execute?: (input: I) => Promise<O>;
  /** O que o MODELO vê do resultado (a UI recebe o resultado completo). */
  toModelOutput?: (output: O) => unknown;
};

/** Ferramenta executada no servidor, com input tipado pelo zod. */
export function serverTool<S extends z.ZodType, O>(def: {
  name: string;
  description: string;
  schema: S;
  execute: (input: z.infer<S>) => Promise<O>;
  toModelOutput?: (output: O) => unknown;
}): ToolDef<z.infer<S>, O> {
  return {
    name: def.name,
    description: def.description,
    input: { kind: "zod", schema: def.schema },
    execute: def.execute,
    toModelOutput: def.toModelOutput,
  };
}

/** Ferramenta executada no navegador (ex.: ponte de agente do ui-sdk). */
export function browserTool(def: { name: string; description: string; inputSchema: JsonSchema }): ToolDef {
  return { name: def.name, description: def.description, input: { kind: "json", schema: def.inputSchema } };
}
