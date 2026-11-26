import "server-only";
import type { ModelPrice } from "./types";

/*
 * Tabela de preços da API PÚBLICA de modelos do OpenRouter (não manda nada nosso, nem a chave).
 * Os modelos free custam US$ 0; com essa tabela a tela mostra quanto o mesmo uso
 * custaria num modelo pago. Cache de 1 hora em memória.
 */

let cache: { at: number; prices: ModelPrice[] } | undefined;
const TTL = 60 * 60 * 1000;

type ApiModel = {
  id: string;
  name: string;
  pricing?: { prompt?: string; completion?: string; input_cache_read?: string };
};

export async function getPrices(): Promise<ModelPrice[]> {
  if (cache && Date.now() - cache.at < TTL) return cache.prices;
  const res = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`OpenRouter respondeu ${res.status}`);
  const { data } = (await res.json()) as { data: ApiModel[] };
  const prices = data
    .map((m) => ({
      id: m.id,
      name: m.name,
      prompt: Number(m.pricing?.prompt ?? 0),
      completion: Number(m.pricing?.completion ?? 0),
      cacheRead: m.pricing?.input_cache_read ? Number(m.pricing.input_cache_read) : null,
    }))
    // Só modelos pagos com preço fixo (o roteador automático tem preço -1).
    .filter((m) => m.prompt > 0 && m.completion > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  cache = { at: Date.now(), prices };
  return prices;
}
