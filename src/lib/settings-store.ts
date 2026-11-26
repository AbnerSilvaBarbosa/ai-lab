"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_ENGINE } from "@/core/engines-catalog";
import { DEFAULT_PROMPT_STORE } from "@/core/prompts/catalog";
import { DEFAULT_MODEL } from "@/core/models";

// Store mínima (sem lib) do que o header escolhe (modelo e engine) e do registro de prompts.
// Os chats leem `getSettings()` no momento de enviar cada mensagem.
export type Settings = { model: string; engine: string; promptStore: string };

const KEY = "ai-lab:settings";
const DEFAULTS: Settings = { model: DEFAULT_MODEL, engine: DEFAULT_ENGINE, promptStore: DEFAULT_PROMPT_STORE };
const listeners = new Set<() => void>();
let current: Settings | undefined;

export function getSettings(): Settings {
  if (current) return current;
  try {
    current = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    current = DEFAULTS;
  }
  return current!;
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...getSettings(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {}
  listeners.forEach((l) => l());
}

export function useSettings() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getSettings,
    () => DEFAULTS,
  );
}
