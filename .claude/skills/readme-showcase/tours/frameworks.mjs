// Clipe do README: docs/clips/frameworks.gif (+ .mp4). Para regravar, veja ../SKILL.md.
//   node .claude/skills/readme-showcase/tours/frameworks.mjs [pasta-de-saída]
// Usa o OpenCode Go (modelo padrão da tela) em poucas chamadas, e o Postgres da bancada (docker compose up -d bench-db) no nível 4.
import os from "node:os";
import path from "node:path";
import { startRecording } from "../scripts/recorder.mjs";

const rec = await startRecording({ out: process.argv[2] ?? path.join(os.tmpdir(), "readme-showcase", "frameworks") });
const { page, pause } = rec;

const level = (n) => page.getByRole("navigation", { name: "Níveis" }).getByRole("button").nth(n - 1);
const fw = (name) => page.getByRole("radio", { name, exact: true }).or(page.getByRole("button", { name, exact: true })).first();
const idle = () => page.getByRole("button", { name: /Enviar/ }).waitFor({ timeout: 120_000 });

async function ask(text, label) {
  const box = page.locator("form input").last();
  await rec.type(box, text);
  await rec.click(page.getByRole("button", { name: /Enviar/ }));
  await rec.reveal(page.locator("form").last(), "end", 500);
  rec.waitStart(label);
  await page.waitForFunction(() => !/Rodando…|o framework está trabalhando…/.test(document.querySelector("main")?.innerText ?? ""), null, { timeout: 120_000 });
  await idle();
  rec.waitEnd(label);
  await rec.reveal(page.locator("form").last(), "end", 500);
}

await rec.goto("/frameworks");
await page.getByRole("navigation", { name: "Níveis" }).waitFor();
await pause(1200);

// Nível 1: chat em stream, no AI SDK
await ask("Em uma frase: o que é MRR?", "chat");
await pause(1800);

// Nível 3: o agente chamando as tools, no Mastra
await rec.reveal(page.getByRole("navigation", { name: "Níveis" }), "start");
await rec.click(level(3));
await pause(700);
await rec.click(fw("Mastra"));
await pause(600);
await ask("Qual foi o MRR de novembro de 2026?", "agent");
await pause(2200);

// Nível 4: memória entre sessões, no LangChain
await rec.reveal(page.getByRole("navigation", { name: "Níveis" }), "start");
await rec.click(level(4));
await pause(700);
await rec.click(fw("LangChain"));
await pause(600);
await ask("Oi! Meu nome é Ana e prefiro respostas bem curtas.", "mem1");
await pause(1200);
await rec.click(page.getByRole("button", { name: /Nova sessão/ }));
await pause(800);
await ask("Como eu me chamo?", "mem2");
await pause(2500);

// O modo Benchmark continua a um clique
await rec.reveal(page.getByRole("navigation", { name: "Níveis" }), "start");
await rec.click(page.getByRole("radio", { name: /Benchmark/ }).or(page.getByRole("button", { name: /Benchmark/ })).first());
await pause(2500);
await rec.finish();
