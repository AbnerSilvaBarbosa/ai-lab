import "server-only";
import type { PromptStoreId } from "../catalog";
import { braintrustStore } from "./braintrust";
import { clickhouseStore } from "./clickhouse";
import { langfuseStore } from "./langfuse";
import { promptlayerStore } from "./promptlayer";
import type { PromptStore } from "./types";

// Registro dos stores prontos. Novo registro = nova linha aqui (e no catálogo).
const stores: Partial<Record<PromptStoreId, PromptStore>> = {
  clickhouse: clickhouseStore,
  langfuse: langfuseStore,
  promptlayer: promptlayerStore,
  braintrust: braintrustStore,
};

export function getStore(id: PromptStoreId): PromptStore {
  return stores[id] ?? clickhouseStore;
}

/** Situação de cada registro para a tela: implementado e o que falta no .env.local (nunca os valores). */
export function storesStatus() {
  return Object.fromEntries(
    (["clickhouse", "langfuse", "promptlayer", "braintrust"] as PromptStoreId[]).map((id) => {
      const s = stores[id];
      return [id, { implemented: !!s, missing: s ? s.missingConfig() : [] }];
    }),
  );
}
