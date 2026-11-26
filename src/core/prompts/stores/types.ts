import type { PromptStoreId } from "../catalog";
import type { PromptVersion } from "../types";

/*
 * Contrato de um registro de prompts. Mesma ideia dos engines: a tela e o chat
 * falam só com isto; trocar de ferramenta = trocar a implementação.
 * `promptId` é o id do cenário ('analyst' | 'ui-driver'); cada store decide o nome lá dentro.
 */
export interface PromptStore {
  id: PromptStoreId;
  /** Faltando configuração, devolve o que falta (a tela mostra). */
  missingConfig(): string[];
  /** Todas as versões (mais nova primeiro) e qual está em produção. */
  list(promptId: string): Promise<{ versions: PromptVersion[]; production: number | null }>;
  get(promptId: string, version: number): Promise<PromptVersion | null>;
  getProduction(promptId: string): Promise<PromptVersion | null>;
  /** Cria a próxima versão (imutável). */
  create(promptId: string, template: string, note: string): Promise<PromptVersion>;
  /** Aponta o rótulo de produção para `version` (publicar ou rollback). */
  publish(promptId: string, version: number): Promise<void>;
  /** Link para ver este prompt na interface da ferramenta. */
  consoleLink?(promptId: string): string | undefined;
}

/** Nome do prompt nas ferramentas externas. */
export const externalName = (promptId: string) => `ai-lab-${promptId}`;
