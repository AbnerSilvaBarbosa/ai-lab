import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import type { ToolCallLog } from "./types";

/*
 * Registro das chamadas de tool de UMA execução, para a demonstração da tela (o que o agente chamou, com que
 * argumentos e o que voltou). As tools neutras se embrulham com `logged`; o executor roda o caso dentro de
 * `withToolLog`. AsyncLocalStorage separa as execuções simultâneas sem tocar no código dos frameworks.
 */

const store = new AsyncLocalStorage<ToolCallLog[]>();

export async function withToolLog<T>(fn: () => Promise<T>): Promise<{ result: T; calls: ToolCallLog[] }> {
  const calls: ToolCallLog[] = [];
  const result = await store.run(calls, fn);
  return { result, calls };
}

/** Embrulha o execute de uma tool neutra: anota a chamada se houver um registro ativo. */
export function logged<A, R>(tool: string, execute: (args: A) => Promise<R>, agent?: string): (args: A) => Promise<R> {
  return async (args: A) => {
    const calls = store.getStore();
    const t0 = performance.now();
    try {
      const result = await execute(args);
      calls?.push({ tool, agent, args, result, ms: Math.round(performance.now() - t0) });
      return result;
    } catch (e) {
      calls?.push({ tool, agent, args, error: e instanceof Error ? e.message : String(e), ms: Math.round(performance.now() - t0) });
      throw e;
    }
  };
}

/** Embrulha todas as tools de um mapa neutro (description + input + execute), mantendo o tipo. */
export function loggedTools<T extends Record<string, { execute: (args: never) => Promise<unknown> }>>(tools: T, agent?: string): T {
  return Object.fromEntries(Object.entries(tools).map(([name, t]) => [name, { ...t, execute: logged(name, t.execute as (a: unknown) => Promise<unknown>, agent) }])) as unknown as T;
}
