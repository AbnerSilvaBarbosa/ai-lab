import type { ModelPrice } from "@/core/observability/types";

const int = new Intl.NumberFormat("pt-BR");
const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const one = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const usd = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdSmall = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", maximumSignificantDigits: 2 });

export const fmtInt = (n: number | null | undefined) => (n == null ? "—" : int.format(n));
export const fmtTokens = (n: number | null | undefined) => (n == null ? "—" : n >= 10_000 ? compact.format(n) : int.format(n));

export function fmtMs(ms: number | null | undefined) {
  if (ms == null) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${one.format(ms / 1000)} s`;
  const m = Math.floor(ms / 60_000);
  return `${m} min ${Math.round((ms % 60_000) / 1000)} s`;
}

/** Centavos de dólar somem com 2 casas; abaixo de 1 centavo mostramos 2 dígitos significativos. */
export function fmtUsd(v: number | null | undefined) {
  if (v == null) return "—";
  if (v === 0) return "US$ 0";
  return (Math.abs(v) < 0.01 ? usdSmall : usd).format(v);
}

export function fmtTime(ms: number) {
  const d = new Date(ms);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** "nvidia/nemotron-3.5-super-vl:free" -> "nemotron-3.5-super-vl" */
export const shortModel = (id: string) => id.split("/").pop()!.replace(/:free$/, "");

export const SCENARIO_LABEL: Record<string, string> = { analyst: "assistant-ui", "ui-driver": "ui-sdk" };

type TokenUse = { input_tokens: number; cached_tokens: number; output_tokens: number };

/** Quanto o mesmo uso custaria no modelo `p` (preço por token; cache lido é mais barato quando o modelo tem). */
export function estimateCost(u: TokenUse, p: ModelPrice | undefined) {
  if (!p) return null;
  const fresh = Math.max(0, u.input_tokens - u.cached_tokens);
  return fresh * p.prompt + u.cached_tokens * (p.cacheRead ?? p.prompt) + u.output_tokens * p.completion;
}

/** US$ por milhão de tokens, para mostrar o preço de referência. */
export const perMillion = (perToken: number) => one.format(perToken * 1_000_000);

/** "Anthropic: Claude Sonnet 5.5" -> "Claude Sonnet 5.5" */
export const priceName = (p: ModelPrice) => p.name.replace(/^[^:]+:\s*/, "");
