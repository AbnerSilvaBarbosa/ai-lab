import { resolveBenchModel } from "@/core/bench/catalog";
import { splitBenchModel } from "@/core/bench/providers";
import { FRAMEWORKS, type Framework } from "@/core/bench/types";
import { runCase, streamCase } from "@/engines/bench";

export const maxDuration = 300;

/** Roda um caso. Nível 1 responde NDJSON em stream; níveis 2 e 3, JSON com a execução medida. */
export async function POST(req: Request) {
  const body = (await req.json()) as { framework?: string; level?: number; caseId?: string; model?: string };
  const keyVar = splitBenchModel(resolveBenchModel(body.model)).provider === "opencode-go" ? "OPENCODE_API_KEY" : "OPENROUTER_API_KEY";
  if (!process.env[keyVar]) return Response.json({ error: `Defina ${keyVar} no .env.local` }, { status: 500 });
  const fw = FRAMEWORKS.find((f) => f === body.framework) as Framework | undefined;
  if (!fw) return Response.json({ error: "framework inválido" }, { status: 400 });
  const model = resolveBenchModel(body.model);
  const caseId = String(body.caseId ?? "0");
  if (body.level === 1) {
    return new Response(streamCase(fw, caseId, model, req.signal), { headers: { "content-type": "application/x-ndjson; charset=utf-8" } });
  }
  return Response.json(await runCase(fw, Number(body.level), caseId, model, req.signal));
}
