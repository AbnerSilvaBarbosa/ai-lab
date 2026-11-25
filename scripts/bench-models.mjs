// Mini benchmark: roda a mesma pergunta em cada modelo, nos dois cenários, e resume o que aconteceu.
// Uso (com `npm run dev` rodando): node scripts/bench-models.mjs [baseUrl]
const BASE = process.argv[2] ?? "http://localhost:3000";

const MODELS = [
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "nvidia/nemotron-3.5-super-vl:free",
  "google/gemma-4-31b-it:free",
  "inclusionai/ling-3.2-flash:free",
  "baidu/ernie-5.5-flash-preview:free",
  "openrouter/free",
];

const CASES = [
  { scenario: "analyst", text: "Quais as 5 categorias com mais receita nos últimos 12 meses? Mostre num gráfico de barras." },
  { scenario: "ui-driver", text: "Mostra a receita por categoria em barras" },
];

async function run(model, { scenario, text }) {
  const started = Date.now();
  const res = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      scenario,
      engine: "ai-sdk",
      model,
      messages: [{ id: "u1", role: "user", parts: [{ type: "text", text }] }],
    }),
  });
  const calls = [];
  const errors = [];
  let textOut = "";
  for (const line of (await res.text()).split("\n")) {
    if (!line.startsWith("data: ") || line === "data: [DONE]") continue;
    const e = JSON.parse(line.slice(6));
    if (e.type === "tool-input-available") calls.push(e.toolName);
    if (e.type === "tool-output-error") errors.push(`${e.toolCallId.slice(0, 6)}: ${e.errorText.slice(0, 90)}`);
    if (e.type === "error") errors.push(e.errorText.slice(0, 120));
    if (e.type === "text-delta") textOut += e.delta;
  }
  return { s: ((Date.now() - started) / 1000).toFixed(1), calls, errors, text: textOut.replace(/\s+/g, " ").slice(0, 110) };
}

for (const model of MODELS) {
  for (const c of CASES) {
    const r = await run(model, c).catch((e) => ({ s: "-", calls: [], errors: [String(e)], text: "" }));
    console.log(
      `${model.padEnd(42)} ${c.scenario.padEnd(9)} ${String(r.s).padStart(5)}s  calls=[${r.calls.join(",")}]` +
        (r.errors.length ? `  ERROS=${JSON.stringify(r.errors)}` : "") +
        (r.text ? `\n${" ".repeat(44)}"${r.text}"` : ""),
    );
  }
}
