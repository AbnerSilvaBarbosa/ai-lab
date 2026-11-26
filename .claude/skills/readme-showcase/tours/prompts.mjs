// Clipe do README: docs/clips/prompts.gif (+ .mp4). Para regravar, veja ../SKILL.md.
//   node .claude/skills/readme-showcase/tours/prompts.mjs [pasta-de-saída]
import os from "node:os";
import path from "node:path";
import { startRecording } from "../scripts/recorder.mjs";
const rec = await startRecording({ out: process.argv[2] ?? path.join(os.tmpdir(), "readme-showcase", "prompts") });
const { page, pause } = rec;

await rec.goto("/prompts");
// guia: mostra e recolhe
await rec.moveTo(page.getByText("Testar antes de publicar"));
await pause(800);
await rec.click(page.getByRole("button", { name: /Como funciona o versionamento/ }));
await pause(900);
// onde o prompt mora
await rec.reveal(page.getByRole("heading", { name: "Onde o prompt mora" }), "start");
for (const name of [/^ClickHouse/, /^Langfuse/, /^PromptLayer/, /^Braintrust/]) {
  await rec.moveTo(page.getByRole("radio", { name }).first().locator("..")).catch(() => rec.moveTo(page.getByText(name).first()));
  await pause(550);
}
// versões: escolhe a v2 e mostra o prompt final
await rec.reveal(page.getByRole("heading", { name: "Versões" }), "start");
await rec.click(page.getByRole("button", { name: /^v2/ }).first());
await pause(1200);
await rec.click(page.getByRole("button", { name: "Ver prompt final" }));
await pause(1800);
await rec.moveTo(page.getByRole("button", { name: /Publicar v2/ }));
await pause(900);
await rec.click(page.getByRole("button", { name: "Editar template" }));
await pause(600);
// sandbox: produção x v2
await rec.reveal(page.getByRole("heading", { name: "Sandbox" }), "start");
await rec.click(page.getByRole("button", { name: /Como evoluiu a receita mês a mês/ }));
await pause(600);
await rec.click(page.getByRole("button", { name: "Rodar" }));
rec.waitStart("sandbox");
await page.getByRole("button", { name: "Parar" }).first().waitFor({ timeout: 15000 }).catch(() => {});
await pause(400);
await rec.reveal(page.getByText(/Produção · v1/).first(), "start");
await rec.moveTo(page.getByText(/Produção · v1/).first());
await page.waitForFunction(() => ![...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Parar"), null, { timeout: 400_000, polling: 500 });
await rec.waitStable(() => page.locator("main").innerText(), 3000, 60_000);
rec.waitEnd("sandbox");
await pause(1500);
const footers = page.locator("section footer");
await rec.sweep(page.locator(".recharts-surface").last(), [0.3, 0.6, 0.85], 0.5, 500).catch(() => {});
await rec.reveal(footers.first(), "end");
await rec.moveTo(footers.first());
await pause(1200);
await rec.moveTo(footers.last());
await pause(2500);
await rec.finish();
