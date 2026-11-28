import { SIZES, isImageEngine } from "@/core/images/catalog";
import { generateImage } from "@/engines/images";

// Uma imagem: { engine, prompt, size, seed? }. A tela chama uma vez por gerador, em paralelo.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { engine?: string; prompt?: string; size?: string; seed?: number | string };
  if (!isImageEngine(body.engine)) return Response.json({ error: "engine inválido" }, { status: 400 });
  const prompt = body.prompt?.trim().slice(0, 2000);
  if (!prompt) return Response.json({ error: "prompt vazio" }, { status: 400 });
  const size = SIZES.find((s) => s.id === body.size) ?? SIZES[0];
  const seed = body.seed === undefined || body.seed === "" ? undefined : Number(body.seed);

  const run = await generateImage(
    body.engine,
    { prompt, width: size.width, height: size.height, seed: Number.isFinite(seed) ? seed : undefined },
    req.signal,
  );
  return Response.json(run);
}
