// Clipe do README: docs/clips/observabilidade.gif (+ .mp4). Para regravar, veja ../SKILL.md.
//   node .claude/skills/readme-showcase/tours/observabilidade.mjs [pasta-de-saída]
import os from "node:os";
import path from "node:path";
import { startRecording } from "../scripts/recorder.mjs";
const rec = await startRecording({ out: process.argv[2] ?? path.join(os.tmpdir(), "readme-showcase", "observabilidade") });
const { page, pause } = rec;
const section = (t) => page.locator(`section:has(h2:text-is("${t}"))`).first();

await rec.goto("/observabilidade");
// guia: como o trace nasce, é coletado e guardado, e as ferramentas lado a lado
const guide = page.locator("section", { hasText: "Como funciona o trace de IA" }).first();
await guide.getByText("Nasce no servidor").waitFor();
await pause(700);
for (const t of ["Nasce no servidor", "O AI SDK coleta", "Integrações levam", "Um banco guarda, uma tela mostra"]) {
  await rec.moveTo(guide.getByText(t, { exact: true }));
  await pause(900);
}
await rec.moveTo(guide.getByText("ClickHouse ou Postgres?"));
await pause(1400);
await rec.reveal(guide.locator("table"), "center");
for (const t of ["Esta tela", "Arize Phoenix", "AI SDK DevTools"]) {
  await rec.moveTo(guide.locator("tr", { hasText: t }).first());
  await pause(900);
}
await pause(800);
// fecha o guia e vai para os números
await rec.reveal(guide.getByRole("button", { name: /Como funciona o trace de IA/ }), "center");
await rec.click(guide.getByRole("button", { name: /Como funciona o trace de IA/ }));
await pause(900);
// KPIs
for (const t of ["Tokens", "Se fosse um modelo pago", "Duração (p50)"]) {
  await rec.moveTo(page.getByText(t, { exact: true }).first());
  await pause(650);
}
// gráfico de tokens
await rec.sweep(section("Tokens no tempo").locator(".recharts-surface").first(), [0.55, 0.78, 0.84, 0.9], 0.75, 600);
// comparar custo: troca o modelo de referência
await rec.reveal(section("Comparar custo"), "center");
const combo = section("Comparar custo").getByRole("combobox").first();
await rec.click(combo);
await page.keyboard.press("ControlOrMeta+a");
await page.keyboard.type("gpt-5", { delay: 60 });
await pause(900);
const opt = page.getByRole("option").first();
if (await opt.count()) { await rec.click(opt); } else { await page.keyboard.press("Escape"); }
await pause(900);
await rec.moveTo(page.getByText("Se fosse um modelo pago").first()).catch(() => {});
await pause(900);
// ferramentas
await rec.reveal(section("Ferramentas"), "center");
await rec.moveTo(section("Ferramentas").locator("tbody tr").first());
await pause(900);
// execuções -> detalhe
const runs = section("Execuções");
await rec.reveal(runs, "start");
await pause(500);
const row = runs.locator("tbody tr").filter({ hasText: /sandbox/i }).first();
const target = (await row.count()) ? row : runs.locator("tbody tr").first();
await rec.moveTo(runs.locator("tbody tr").nth(2)); await pause(400);
await rec.click(target);
const dlg = page.getByRole("dialog", { name: "Detalhe da execução" });
await dlg.waitFor();
await pause(1500);
// passa pela linha do tempo
const bars = dlg.locator(".obs-bar, [data-bar]");
const n = Math.min(await bars.count(), 6);
for (let i = 0; i < n; i++) { await rec.moveTo(bars.nth(i)).catch(() => {}); await pause(450); }
await pause(800);
// rola o painel até o detalhe das ferramentas
await rec.click(dlg.locator("summary", { hasText: "Passo 2" }).first());
await pause(1200);
await rec.reveal(dlg.locator("details[open]").first(), "end", 1800);
await pause(2200);
await rec.click(dlg.getByRole("button", { name: "Fechar" }));
await pause(1200);
await rec.finish();
