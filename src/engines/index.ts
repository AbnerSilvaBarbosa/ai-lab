import "server-only";
import { DEFAULT_ENGINE, ENGINES } from "@/core/engines-catalog";
import { aiSdkEngine } from "./ai-sdk";
import type { ChatEngine } from "./types";

// Registro dos engines prontos. Novo engine = nova linha aqui (e `ready: true` no catálogo).
const registry: Record<string, ChatEngine> = {
  [aiSdkEngine.id]: aiSdkEngine,
};

/**
 * Ordem de escolha: o que o front pediu > AI_ENGINE do .env > padrão.
 * Pedido de engine que ainda não existe cai para o padrão (com aviso no log).
 */
export function resolveEngine(requested?: unknown): ChatEngine {
  const wanted = (typeof requested === "string" && requested) || process.env.AI_ENGINE || DEFAULT_ENGINE;
  const engine = registry[wanted];
  if (engine) return engine;
  const known = ENGINES.some((e) => e.id === wanted);
  console.warn(`[engines] "${wanted}" ${known ? "ainda não implementado" : "desconhecido"}; usando ${DEFAULT_ENGINE}`);
  return registry[DEFAULT_ENGINE];
}
