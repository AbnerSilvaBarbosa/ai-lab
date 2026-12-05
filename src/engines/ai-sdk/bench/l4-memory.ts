import "server-only";
import { generateText, isStepCount, tool, type ModelMessage } from "ai";
import { z } from "zod";
import { MAX_OUTPUT_TOKENS } from "@/core/bench/catalog";
import { benchPool } from "@/core/bench/db";
import { L4_MAX_STEPS, L4_PROFILE_TEMPLATE, L4_SYSTEM, PROFILE_TOOL, profilePrompt, WINDOW } from "@/core/bench/memory";
import type { BenchImpl } from "@/core/bench/types";
import { benchModel } from "./model";

// Nível 4: o AI SDK não tem memória, então é tudo nosso: duas tabelas (histórico por thread e
// perfil por usuário), a janela cortada na consulta e uma tool que grava o perfil.
const ready = benchPool().query(`
  create table if not exists bench_aisdk_l4_messages (id bigserial primary key, thread_id text not null, msg jsonb not null);
  create index if not exists bench_aisdk_l4_messages_thread on bench_aisdk_l4_messages (thread_id, id);
  create table if not exists bench_aisdk_l4_profiles (user_id text primary key, perfil text not null);
`);

export const l4: BenchImpl["l4"] = async ({ model, userId, threadId, message, signal }) => {
  await ready;
  const db = benchPool();
  const profile = await db.query<{ perfil: string }>("select perfil from bench_aisdk_l4_profiles where user_id = $1", [userId]);
  const recent = await db.query<{ msg: ModelMessage }>(
    "select msg from (select id, msg from bench_aisdk_l4_messages where thread_id = $1 order by id desc limit $2) t order by id",
    [threadId, WINDOW],
  );
  // A janela pode começar no meio de um turno (resultado de tool sem a chamada): começa na 1ª mensagem do usuário.
  const history = recent.rows.map((r) => r.msg);
  const start = history.findIndex((m) => m.role === "user");
  const window = start < 0 ? [] : history.slice(start);
  const perfil = profile.rows[0]?.perfil ?? L4_PROFILE_TEMPLATE;
  const userMsg: ModelMessage = { role: "user", content: message };

  const result = await generateText({
    model: benchModel(model),
    system: `${L4_SYSTEM}\n\n${profilePrompt(perfil)}`,
    messages: [...window, userMsg],
    tools: {
      [PROFILE_TOOL.name]: tool({
        description: PROFILE_TOOL.description,
        inputSchema: z.object({ perfil: z.string().describe("O perfil inteiro, em Markdown") }),
        execute: async ({ perfil }) => {
          await db.query(
            "insert into bench_aisdk_l4_profiles (user_id, perfil) values ($1, $2) on conflict (user_id) do update set perfil = excluded.perfil",
            [userId, perfil],
          );
          return { ok: true };
        },
      }),
    },
    stopWhen: isStepCount(L4_MAX_STEPS),
    temperature: 0,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    abortSignal: signal,
  });

  // Grava o turno inteiro (pergunta, chamadas de tool e resposta) para a próxima janela.
  for (const msg of [userMsg, ...result.response.messages]) {
    await db.query("insert into bench_aisdk_l4_messages (thread_id, msg) values ($1, $2)", [threadId, JSON.stringify(msg)]);
  }
  return {
    text: result.text,
    usage: { input: result.totalUsage.inputTokens ?? 0, output: result.totalUsage.outputTokens ?? 0 },
    context: { profile: perfil, window: window.map(toContext) },
  };
};

export const l4Profile: BenchImpl["l4Profile"] = async ({ userId }) => {
  await ready;
  const { rows } = await benchPool().query<{ perfil: string }>("select perfil from bench_aisdk_l4_profiles where user_id = $1", [userId]);
  return rows[0]?.perfil ?? null;
};

/** Para a tela: a mensagem como o modelo recebeu (texto, "→ tool" na chamada, "← tool" no resultado). */
const toContext = (m: ModelMessage) => ({
  role: m.role,
  text:
    typeof m.content === "string"
      ? m.content
      : m.content.map((p) => (p.type === "text" ? p.text : p.type === "tool-call" ? `→ ${p.toolName}` : p.type === "tool-result" ? `← ${p.toolName}` : "")).filter(Boolean).join(" "),
});
