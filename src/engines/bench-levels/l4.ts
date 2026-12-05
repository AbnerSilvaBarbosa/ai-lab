import "server-only";
import { MEMORY_CASES, scoreMemory } from "@/core/bench/memory";
import type { BenchImpl, L4Result, MemoryTurn } from "@/core/bench/types";
import type { LevelOutcome } from "./types";

// Nível 4: monta as sessões (uma thread por sessão, o mesmo usuário novo em todas) e chama a
// implementação turno a turno. Usuário novo a cada execução: nada vaza de uma rodada para outra.
export async function runL4(impl: BenchImpl, caseId: string, model: string, signal?: AbortSignal): Promise<LevelOutcome> {
  const c = MEMORY_CASES.find((x) => x.id === caseId);
  if (!c) throw new Error(`caso ${caseId} não existe`);
  const userId = `bench-l4-${crypto.randomUUID()}`;
  const usage = { input: 0, output: 0 };
  let last: L4Result | undefined;
  let turns = 0;
  const sessions: { threadId: string; turns: MemoryTurn[] }[] = [];
  for (const [i, session] of c.sessions.entries()) {
    const threadId = `${userId}-s${i + 1}`;
    const log: MemoryTurn[] = [];
    for (const message of session) {
      last = await impl.l4({ model, userId, threadId, message, signal });
      usage.input += last.usage.input;
      usage.output += last.usage.output;
      log.push({ user: message, assistant: last.text, inputTokens: last.usage.input, context: last.context });
      turns++;
    }
    sessions.push({ threadId, turns: log });
  }
  // O que ficou gravado no fim (o perfil que a próxima sessão receberia).
  const profile = await impl.l4Profile({ userId, threadId: sessions.at(-1)!.threadId }).catch(() => null);
  const text = last?.text ?? "";
  return {
    ...scoreMemory(text, c),
    usage,
    output: text,
    extra: { turns, lastInput: last?.usage.input ?? 0 },
    trace: `${c.sessions.length} ${c.sessions.length === 1 ? "sessão" : "sessões"} · ${turns} turnos`,
    detail: { kind: "memory", sessions, profile, expect: c.expect, reject: c.reject ?? [] },
  };
}
