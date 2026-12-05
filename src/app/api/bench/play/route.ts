import { resolveBenchModel } from "@/core/bench/catalog";
import { splitBenchModel } from "@/core/bench/providers";
import { FRAMEWORKS, type Framework } from "@/core/bench/types";
import { streamPrompt } from "@/engines/bench";
import { play, type PlayInput } from "@/engines/bench-play";

export const maxDuration = 300;

/** Demonstração interativa: roda um nível com a entrada da tela. Nível 1 responde NDJSON em stream. */
export async function POST(req: Request) {
  const body = (await req.json()) as { framework?: string; model?: string; level?: number; prompt?: string } & Record<string, unknown>;
  const fw = FRAMEWORKS.find((f) => f === body.framework) as Framework | undefined;
  if (!fw) return Response.json({ error: "framework inválido" }, { status: 400 });
  const model = resolveBenchModel(body.model);
  const keyVar = splitBenchModel(model).provider === "opencode-go" ? "OPENCODE_API_KEY" : "OPENROUTER_API_KEY";
  if (!process.env[keyVar]) return Response.json({ error: `Defina ${keyVar} no .env.local` }, { status: 500 });
  if (body.level === 1) {
    const stream = streamPrompt(fw, "play", String(body.prompt ?? ""), model, req.signal);
    return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8" } });
  }
  try {
    return Response.json(await play(fw, model, body as unknown as PlayInput, req.signal));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
