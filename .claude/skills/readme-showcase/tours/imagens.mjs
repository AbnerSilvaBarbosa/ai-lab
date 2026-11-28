// Clipe do README: docs/clips/imagens.gif (+ .mp4). Para regravar, veja ../SKILL.md.
//   node .claude/skills/readme-showcase/tours/imagens.mjs [pasta-de-saída]
// Precisa de `npm run imagem` no ar (modelo carregado). A espera pelas imagens entra acelerada.
import os from "node:os";
import path from "node:path";
import { startRecording } from "../scripts/recorder.mjs";

const rec = await startRecording({ out: process.argv[2] ?? path.join(os.tmpdir(), "readme-showcase", "imagens") });
const { page, pause } = rec;

await rec.goto("/imagens");
await page.locator("article", { hasText: "No seu Mac" }).getByText("no ar").waitFor({ timeout: 120_000 });
for (const name of ["No seu Mac", "Cloudflare", "Pollinations"]) {
  await rec.moveTo(page.locator("article", { hasText: name }).first());
  await pause(600);
}

// prompt: uma das ideias prontas, formato paisagem
await rec.click(page.getByRole("button", { name: /^Professor gravando aula/ }));
await pause(500);
await rec.click(page.getByRole("button", { name: "Paisagem" }));
await pause(500);
await rec.click(page.getByRole("button", { name: /^Gerar/ }));
await rec.reveal(page.locator("figure").first(), "center", 900);

rec.waitStart("gerar");
await page.waitForFunction(() => document.querySelectorAll("figure").length > 0 && !document.body.innerText.includes("gerando…"), null, {
  timeout: 300_000,
});
rec.waitEnd("gerar");
await pause(1500);

// os números de cada coluna
for (const f of await page.locator("figure").all()) {
  await rec.moveTo(f.locator("figcaption"));
  await pause(700);
}
await rec.moveTo(page.getByText(/^pico /).first());
await pause(1500);

// imagem grande
await rec.click(page.getByRole("button", { name: "Ver em tamanho grande" }).first());
await pause(2200);
await rec.click(page.getByRole("button", { name: "Fechar" }));
await pause(900);
await rec.finish();
