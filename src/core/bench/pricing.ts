import "server-only";
import { OPENCODE_GO, splitBenchModel } from "./providers";
import type { Usage } from "./types";

/*
 * Custo igual para os três: tokens × preço público do modelo.
 * (Cada framework expõe o custo real de um jeito, ou não expõe; assim a comparação é justa.)
 * OpenRouter: preço por token. OpenCode Go: preço de tabela por milhão. Na assinatura, o que
 * desconta da cota mensal é menos que isso, mas o preço de tabela deixa os dois comparáveis.
 */

type Price = { in: number; out: number };
const caches = new Map<string, { at: number; prices: Map<string, Price> }>();

async function cached(key: string, load: () => Promise<Map<string, Price>>) {
  const hit = caches.get(key);
  if (hit && Date.now() - hit.at < 3_600_000) return hit.prices;
  const prices = await load();
  caches.set(key, { at: Date.now(), prices });
  return prices;
}

const openrouterPrices = () =>
  cached("openrouter", async () => {
    const res = await fetch("https://openrouter.ai/api/v1/models", { cache: "no-store" });
    const json = (await res.json()) as { data: { id: string; pricing: { prompt: string; completion: string } }[] };
    return new Map(json.data.map((m) => [m.id, { in: Number(m.pricing.prompt), out: Number(m.pricing.completion) }]));
  });

const goPrices = () =>
  cached("opencode-go", async () => {
    const res = await fetch(OPENCODE_GO.modelsURL, { cache: "no-store" });
    const json = (await res.json()) as { data: { id: string; cost?: { text?: { input?: { price: number }; output?: { price: number } } } }[] };
    return new Map(json.data.map((m) => [m.id, { in: (m.cost?.text?.input?.price ?? 0) / 1e6, out: (m.cost?.text?.output?.price ?? 0) / 1e6 }]));
  });

export async function costOf(id: string, u: Usage): Promise<number | null> {
  try {
    const { provider, model } = splitBenchModel(id);
    const p = (await (provider === "opencode-go" ? goPrices() : openrouterPrices())).get(model);
    return p ? u.input * p.in + u.output * p.out : null;
  } catch {
    return null;
  }
}
