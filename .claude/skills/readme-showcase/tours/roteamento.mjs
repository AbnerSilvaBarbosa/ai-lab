// Clipe do README: docs/clips/roteamento.gif (+ .mp4). Para regravar, veja ../SKILL.md.
//   node .claude/skills/readme-showcase/tours/roteamento.mjs [pasta-de-saída]
// Usa crédito do OpenRouter: 12 pedidos curtos, por volta de US$ 0,0005 no total.
import os from "node:os";
import path from "node:path";
import { startRecording } from "../scripts/recorder.mjs";

const rec = await startRecording({ out: process.argv[2] ?? path.join(os.tmpdir(), "readme-showcase", "roteamento") });
const { page, pause } = rec;

await rec.goto("/roteamento");
await page.getByText(/^Provedores de /).waitFor({ timeout: 60_000 });
for (const t of ["Nível 1: o provedor", "Nível 2: o modelo", "Como saber quem atendeu"]) {
  await rec.moveTo(page.getByText(t, { exact: true }));
  await pause(700);
}

// a lista de modelos das estratégias de modelo e a corrida
await rec.moveTo(page.getByRole("button", { name: /DeepSeek V4.1 Flash/ }).last());
await pause(700);
await rec.click(page.getByRole("button", { name: /^Correr/ }));
await rec.reveal(page.locator("article", { hasText: "Mais barato" }).first(), "start", 900);

rec.waitStart("correr");
await page.waitForFunction(() => !document.body.innerText.includes("Correndo…"), null, { timeout: 180_000 });
rec.waitEnd("correr");
await pause(1500);

// um modelo: quem atendeu em cada estratégia
for (const name of ["Padrão", "Mais barato", "Mais tokens/s"]) {
  await rec.moveTo(page.locator("article", { hasText: name }).first().locator("p.text-lg"));
  await pause(800);
}
await rec.click(page.locator("article", { hasText: "Mais barato" }).first().locator("summary", { hasText: "Por que esse?" }));
await pause(2200);

// vários modelos
const multi = page.locator("article", { hasText: "Mais barato entre os modelos" });
await rec.reveal(page.getByText(/^Vários modelos/), "start");
await pause(600);
await rec.moveTo(multi.locator("p.text-lg"));
await pause(900);
await rec.click(multi.locator("summary", { hasText: "Por que esse?" }));
await pause(2200);
await rec.moveTo(page.locator("article", { hasText: "Auto Router" }).locator("p.text-lg"));
await pause(1200);

// tabela de provedores com quem cada estratégia escolheu
await rec.reveal(page.getByText(/^Provedores de /), "start");
await pause(1200);
await rec.click(page.getByRole("button", { name: "Tokens/s" }));
await pause(1500);
await rec.click(page.getByRole("button", { name: "Latência" }));
await pause(2000);
await rec.finish();
