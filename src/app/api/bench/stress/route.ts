import { resolveBenchModel } from "@/core/bench/catalog";
import { splitBenchModel } from "@/core/bench/providers";
import { FRAMEWORKS, type Framework } from "@/core/bench/types";
import { coldStart, runStress } from "@/engines/bench-stress";

export const maxDuration = 300;

/** Nível 10: teste de carga num framework (POST) ou cold start (GET ?framework=). */
export async function POST(req: Request) {
  const body = (await req.json()) as { framework?: string; model?: string; total?: number; concurrency?: number; toolFailRate?: number; trace?: boolean };
  const framework = FRAMEWORKS.find((f) => f === body.framework) as Framework | undefined;
  if (!framework) return Response.json({ error: "framework inválido" }, { status: 400 });
  const model = resolveBenchModel(body.model);
  const real = splitBenchModel(model).provider !== "mock";
  // Com modelo de verdade, a concorrência fica baixa: 100 pedidos simultâneos estouram o limite de qualquer provedor (e o termo do Go).
  const total = Math.min(Math.max(1, Number(body.total) || 10), real ? 20 : 200);
  const concurrency = Math.min(Math.max(1, Number(body.concurrency) || total), real ? 5 : 200);
  const toolFailRate = Math.min(Math.max(0, Number(body.toolFailRate) || 0), 0.9);
  return Response.json(await runStress({ framework, model, total, concurrency, toolFailRate, trace: !!body.trace, signal: req.signal }));
}

export async function GET(req: Request) {
  const framework = FRAMEWORKS.find((f) => f === new URL(req.url).searchParams.get("framework"));
  if (!framework) return Response.json({ error: "framework inválido" }, { status: 400 });
  try {
    return Response.json(await coldStart(framework));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
