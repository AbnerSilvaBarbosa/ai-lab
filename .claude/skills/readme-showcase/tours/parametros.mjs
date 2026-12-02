// Clipe do README: docs/clips/parametros.gif (+ .mp4). Para regravar, veja ../SKILL.md.
//   node .claude/skills/readme-showcase/tours/parametros.mjs [pasta-de-saída]
// Usa crédito do OpenRouter: 1 chamada de logprobs + 18 respostas curtas no Mistral Nemo (bem menos de US$ 0,001).
import os from "node:os";
import path from "node:path";
import { startRecording } from "../scripts/recorder.mjs";

const rec = await startRecording({ out: process.argv[2] ?? path.join(os.tmpdir(), "readme-showcase", "parametros") });
const { page, pause } = rec;

await rec.goto("/parametros");
await page.getByText(/Os 20 candidatos somam/).waitFor({ timeout: 60_000 });
await rec.reveal(page.getByRole("heading", { name: /^1\./ }), "start");
await pause(800);

// temperatura: do "sempre o favorito" ao "qualquer um"
for (const name of ["T 0", "T 0,3", "Neutro (T 1)", "T 1,8"]) {
  await rec.click(page.getByRole("button", { name, exact: true }));
  await pause(1300);
}
// min-p e top-p cortando os azarões
await rec.click(page.getByRole("button", { name: "T 1,8 + min-p 0,1" }));
await pause(1500);
await rec.click(page.getByRole("button", { name: "T 1,8 + top-p 0,9" }));
await pause(1500);
await rec.click(page.getByRole("button", { name: "Sortear 100×" }));
await pause(2200);

// na prática: as mesmas configurações gerando texto de verdade
await rec.reveal(page.getByRole("heading", { name: /^2\./ }), "start");
await pause(700);
await rec.click(page.getByRole("button", { name: /^Gerar/ }));
await rec.reveal(page.locator("article", { hasText: "Robô" }).first(), "start", 900);
rec.waitStart("gerar");
await page.waitForFunction(() => !document.body.innerText.includes("Gerando…"), null, { timeout: 120_000 });
rec.waitEnd("gerar");
await pause(1500);
for (const name of ["Robô", "Equilibrado", "Criativo"]) {
  await rec.moveTo(page.locator("article", { hasText: name }).first().locator("header"));
  await pause(1000);
}
await rec.reveal(page.locator("article", { hasText: "Sem freio + min-p" }), "center");
await rec.moveTo(page.locator("article", { hasText: "Sem freio" }).first().locator("ol"));
await pause(1600);
await rec.moveTo(page.locator("article", { hasText: "Sem freio + min-p" }).locator("ol"));
await pause(1800);

// o guia
await rec.reveal(page.getByRole("heading", { name: /^3\./ }), "start");
await pause(1500);
await rec.reveal(page.getByRole("heading", { name: "Receitas por tarefa" }), "start");
await pause(2200);
await rec.finish();
