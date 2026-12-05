import { OPENCODE_GO } from "@/core/bench/providers";

type Meter = { status: "ok" | "rate-limited"; percent: number; resetsAt: string };

/** Quanto da assinatura do OpenCode Go já foi usado (janela de 5 h, semana e mês). Sem chave, devolve null. */
export async function GET() {
  const key = process.env.OPENCODE_API_KEY;
  if (!key) return Response.json({ go: null });
  try {
    const res = await fetch(OPENCODE_GO.usageURL, { headers: { Authorization: `Bearer ${key}`, "User-Agent": OPENCODE_GO.userAgent }, cache: "no-store" });
    if (!res.ok) return Response.json({ go: null, error: `OpenCode Go respondeu ${res.status}` });
    const { usage } = (await res.json()) as { usage: { rolling: Meter; weekly: Meter; monthly: Meter } };
    return Response.json({ go: usage });
  } catch {
    return Response.json({ go: null, error: "sem conexão com o OpenCode Go" });
  }
}
