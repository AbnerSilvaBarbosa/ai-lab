// Clipe do README: docs/clips/decisoes.gif (+ .mp4). Para regravar, veja ../SKILL.md.
//   node .claude/skills/readme-showcase/tours/decisoes.mjs [pasta-de-saída]
// Precisa de `npm run laya` e `npm run kev` no ar. A parte local fica em velocidade real
// (é o que o clipe mostra); só a espera pelo LLM entra acelerada.
import os from "node:os";
import path from "node:path";
import { startRecording } from "../scripts/recorder.mjs";

const rec = await startRecording({ out: process.argv[2] ?? path.join(os.tmpdir(), "readme-showcase", "decisoes") });
const { page, pause } = rec;
const scroller = () => page.locator("h1").first().evaluateHandle((h) => h.closest(".overflow-y-auto"));

await rec.goto("/decisoes");
await page.getByText("no ar").first().waitFor({ timeout: 60_000 });
// os 4 motores
for (const name of ["Laya", "Kev 0.8B", "Jev", "LLM"]) {
  await rec.moveTo(page.locator("article", { hasText: name }).first());
  await pause(550);
}
await rec.click(page.getByText("O que está sendo comparado"));
await pause(500);

// largada: 24 mensagens, LLM nas 6 primeiras
await rec.click(page.getByRole("button", { name: "Largar" }));
await page.getByText("decisões", { exact: false }).first().waitFor();
await (await scroller()).evaluate((el) => el.scrollTo({ top: 300, behavior: "smooth" }));
await rec.moveTo(page.locator("section", { hasText: "decisão · local" }).first());
// locais terminam em poucos segundos: tempo real
await page.waitForFunction(() => (document.body.innerText.match(/\dº ·/g) || []).length >= 2, null, { timeout: 120_000 });
await pause(1800);

// espera pelo LLM (acelerada no clipe)
rec.waitStart("llm");
await page.waitForFunction(() => (document.body.innerText.match(/\dº ·/g) || []).length >= 3, null, { timeout: 400_000 });
rec.waitEnd("llm");
await pause(1200);

// placar
await rec.reveal(page.getByRole("heading", { name: "Tempo por decisão (p50)" }), "start");
await rec.moveTo(page.getByText(/mais rápido/).first());
await pause(1800);
await rec.moveTo(page.locator("table tbody tr").nth(1));
await pause(1500);

// detalhe de uma mensagem
await (await scroller()).evaluate((el) => el.scrollTo({ top: 300, behavior: "smooth" }));
await pause(900);
await rec.click(page.getByRole("button", { name: /^Mensagem m02/ }).first());
await page.getByRole("dialog").waitFor();
await pause(1500);
await rec.moveTo(page.getByRole("dialog").getByText("Urgência").first());
await pause(1500);
await rec.reveal(page.getByRole("dialog").getByText("Sentimento").last(), "center", 1200);
await pause(1800);
await rec.click(page.getByRole("button", { name: "Fechar" }));
await pause(900);
await rec.finish();
