/*
 * Modelo simulado do nível 10: um "LLM" compatível com a API de chat da OpenAI que segue o roteiro do MRR
 * (consultar → calcular → registrar → responder), com latência de 150 a 450 ms e falha 500/429 injetada em
 * uma fração dos pedidos (modelo "f10" = 10%). Serve para medir o FRAMEWORK sob carga (retries, recuperação,
 * idempotência, memória) sem depender nem pagar um provedor de verdade. Fala com e sem stream (SSE).
 */

type Msg = { role: string; content?: unknown; tool_calls?: { id: string; function: { name: string; arguments: string } }[]; tool_call_id?: string };
type Body = { model?: string; messages?: Msg[]; stream?: boolean; stream_options?: { include_usage?: boolean } };
type Call = { name: string; args: Record<string, unknown> };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const text = (c: unknown): string =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((p) => (typeof p === "string" ? p : ((p as { text?: string }).text ?? ""))).join("") : "";
const parse = (s: string) => {
  try {
    return JSON.parse(s) as unknown;
  } catch {
    return undefined;
  }
};

/** O próximo passo do roteiro, olhando só a conversa (o "modelo" não guarda estado). */
function nextStep(messages: Msg[]): Call | { text: string } {
  const names = new Map<string, string>();
  for (const m of messages) for (const c of m.tool_calls ?? []) names.set(c.id, c.function.name);
  const done = new Map<string, unknown>();
  let lastError: string | undefined;
  for (const m of messages.filter((x) => x.role === "tool")) {
    const name = names.get(m.tool_call_id ?? "") ?? "";
    const body = text(m.content);
    const failed = /falha tempor|error|erro/i.test(body) && !/registrado/.test(body);
    lastError = failed ? name : undefined;
    if (!failed) done.set(name, parse(body) ?? body);
  }
  // A tool falhou: repete a mesma chamada (o que um modelo de verdade faria com "tente de novo").
  if (lastError === "consultarAssinaturas" || (!done.has("consultarAssinaturas") && lastError)) return { name: "consultarAssinaturas", args: { mes: "2026-11" } };
  if (!done.has("consultarAssinaturas")) return { name: "consultarAssinaturas", args: { mes: "2026-11" } };
  const rows = done.get("consultarAssinaturas");
  const list = (Array.isArray(rows) ? rows : ((rows as { value?: unknown })?.value ?? [])) as { valorMensal?: number }[];
  if (!done.has("calcular")) return { name: "calcular", args: { operacao: "soma", valores: list.map((r) => r.valorMensal ?? 0) } };
  const calc = done.get("calcular") as { resultado?: number; value?: { resultado?: number } };
  const valor = calc?.resultado ?? calc?.value?.resultado ?? 0;
  if (!done.has("registrarRelatorio")) return { name: "registrarRelatorio", args: { mes: "2026-11", valor } };
  return { text: `O MRR de novembro de 2026 é ${valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}, e o relatório foi registrado.` };
}

export async function POST(req: Request) {
  const body = (await req.json()) as Body;
  const failRate = Number(/^f(\d+)$/.exec(body.model ?? "")?.[1] ?? 0) / 100;
  await sleep(150 + Math.random() * 300);
  if (Math.random() < failRate) {
    const rate = Math.random() < 0.5;
    return Response.json(
      { error: { message: rate ? "Rate limit (falha injetada)" : "Internal error (falha injetada)", type: rate ? "rate_limit_error" : "server_error" } },
      // Como os provedores reais, o 429 diz quando tentar de novo. Sem esse header, o LangChain não repete 429 (desiste na hora).
      { status: rate ? 429 : 500, headers: rate ? { "retry-after": "1" } : undefined },
    );
  }

  const messages = body.messages ?? [];
  const step = nextStep(messages);
  const promptTokens = Math.ceil(JSON.stringify(messages).length / 4);
  const id = `mock-${crypto.randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  const toolCall = "name" in step ? { id: `call_${crypto.randomUUID().slice(0, 8)}`, type: "function", function: { name: step.name, arguments: JSON.stringify(step.args) } } : null;
  const completionTokens = toolCall ? 24 : 32;
  const usage = { prompt_tokens: promptTokens, completion_tokens: completionTokens, total_tokens: promptTokens + completionTokens };
  const finish = toolCall ? "tool_calls" : "stop";

  if (!body.stream) {
    const message = toolCall ? { role: "assistant", content: null, tool_calls: [toolCall] } : { role: "assistant", content: (step as { text: string }).text };
    return Response.json({ id, object: "chat.completion", created, model: body.model, choices: [{ index: 0, message, finish_reason: finish }], usage });
  }

  const enc = new TextEncoder();
  const chunk = (delta: unknown, finish_reason: string | null = null, extra: object = {}) =>
    enc.encode(`data: ${JSON.stringify({ id, object: "chat.completion.chunk", created, model: body.model, choices: [{ index: 0, delta, finish_reason }], ...extra })}\n\n`);
  const stream = new ReadableStream({
    start(ctrl) {
      ctrl.enqueue(chunk({ role: "assistant", content: "" }));
      if (toolCall) ctrl.enqueue(chunk({ tool_calls: [{ index: 0, ...toolCall }] }));
      else for (const w of (step as { text: string }).text.split(/(?<= )/)) ctrl.enqueue(chunk({ content: w }));
      ctrl.enqueue(chunk({}, finish));
      if (body.stream_options?.include_usage) ctrl.enqueue(enc.encode(`data: ${JSON.stringify({ id, object: "chat.completion.chunk", created, model: body.model, choices: [], usage })}\n\n`));
      ctrl.enqueue(enc.encode("data: [DONE]\n\n"));
      ctrl.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
}
