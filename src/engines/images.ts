import "server-only";
import type { ImageEngineId, ImageEngineStatus, ImageRun } from "@/core/images/catalog";

/*
 * Geradores de imagem: o servidor local (mflux, `npm run imagem`), o Workers AI da Cloudflare
 * (precisa de conta, tem cota grátis diária) e o Pollinations (público, sem chave).
 * Todos devolvem a imagem como data URL, e o tempo é medido aqui, do mesmo jeito para os três.
 */

export type ImageRequest = { prompt: string; width: number; height: number; seed?: number };

const localUrl = () => process.env.IMAGEM_URL ?? "http://127.0.0.1:8011";
const cf = () => ({ account: process.env.CLOUDFLARE_ACCOUNT_ID, token: process.env.CLOUDFLARE_API_TOKEN });

export async function generateImage(engine: ImageEngineId, req: ImageRequest, signal?: AbortSignal): Promise<ImageRun> {
  const t0 = performance.now();
  try {
    const part =
      engine === "local" ? await local(req, signal) : engine === "cloudflare" ? await cloudflare(req, signal) : await pollinations(req, signal);
    return { engine, ok: true, ms: Math.round(performance.now() - t0), ...part };
  } catch (err) {
    return { engine, ok: false, ms: Math.round(performance.now() - t0), error: err instanceof Error ? err.message : String(err) };
  }
}

type Part = Omit<ImageRun, "engine" | "ok" | "ms">;

async function local(req: ImageRequest, signal?: AbortSignal): Promise<Part> {
  const r = await fetch(`${localUrl()}/generate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(req),
    signal,
  }).catch(() => {
    throw new Error(`servidor local fora do ar em ${localUrl()}: rode npm run imagem`);
  });
  const j = (await r.json()) as {
    image?: string;
    error?: string;
    ms: number;
    seed: number;
    steps: number;
    width: number;
    height: number;
    peak_gb: number;
    model: string;
    quantize: number | null;
  };
  if (!r.ok || !j.image) throw new Error(j.error ?? `HTTP ${r.status}`);
  return {
    image: j.image,
    model: `${j.model}${j.quantize ? ` · ${j.quantize} bits` : ""}`,
    width: j.width,
    height: j.height,
    seed: j.seed,
    steps: j.steps,
    genMs: j.ms,
    peakGb: j.peak_gb,
  };
}

async function cloudflare(req: ImageRequest, signal?: AbortSignal): Promise<Part> {
  const { account, token } = cf();
  if (!account || !token) throw new Error("sem CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN no .env.local");
  const seed = req.seed ?? Math.floor(Math.random() * 2 ** 31);
  // O FLUX.1 schnell da Cloudflare não recebe largura/altura: sai sempre 1024×1024.
  const steps = 4;
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ prompt: req.prompt, steps, seed }),
    signal,
  });
  const j = (await r.json().catch(() => ({}))) as { result?: { image?: string }; errors?: { message: string }[] };
  if (!r.ok || !j.result?.image) throw new Error(j.errors?.map((e) => e.message).join("; ") || `HTTP ${r.status}`);
  return { image: `data:image/jpeg;base64,${j.result.image}`, model: "flux-1-schnell", width: 1024, height: 1024, seed, steps };
}

async function pollinations(req: ImageRequest, signal?: AbortSignal): Promise<Part> {
  const seed = req.seed ?? Math.floor(Math.random() * 2 ** 31);
  const url = new URL(`https://image.pollinations.ai/prompt/${encodeURIComponent(req.prompt)}`);
  url.search = new URLSearchParams({ width: String(req.width), height: String(req.height), seed: String(seed), nologo: "true" }).toString();
  const r = await fetch(url, { signal });
  const type = r.headers.get("content-type") ?? "";
  if (!r.ok || !type.startsWith("image/")) {
    const text = await r.text().catch(() => "");
    throw new Error(r.status === 429 ? "limite do anônimo: 1 pedido a cada 15 s" : `HTTP ${r.status} ${text.slice(0, 160)}`);
  }
  const b64 = Buffer.from(await r.arrayBuffer()).toString("base64");
  return { image: `data:${type};base64,${b64}`, model: "padrão do Pollinations", width: req.width, height: req.height, seed };
}

async function ping(url: string): Promise<Record<string, unknown> | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1500), cache: "no-store" });
    return r.ok ? ((await r.json()) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function imageEngineStatus(): Promise<ImageEngineStatus[]> {
  const h = await ping(`${localUrl()}/health`);
  const { account, token } = cf();
  const localDetail = !h
    ? `fora do ar em ${localUrl()}: npm run imagem`
    : h.error
      ? `erro ao carregar: ${h.error}`
      : h.loading
        ? `carregando ${h.model} na memória…`
        : `${h.model} · ${h.quantize ? `${h.quantize} bits · ` : ""}${h.default_steps} passos · ${h.device}${h.busy ? " · gerando" : ""}`;
  return [
    { id: "local", online: !!h?.ok, loading: !!h?.loading, detail: localDetail },
    {
      id: "cloudflare",
      online: !!(account && token),
      detail: account && token ? "Workers AI · @cf/black-forest-labs/flux-1-schnell" : "implementado, sem chave (CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN)",
    },
    { id: "pollinations", online: true, detail: "image.pollinations.ai · anônimo" },
  ];
}
