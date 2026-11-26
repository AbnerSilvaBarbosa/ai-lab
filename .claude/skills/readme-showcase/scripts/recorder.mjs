// Gravador de clipes do AI Lab. Um roteiro (tour) importa este arquivo, chama as ações
// e no fim `rec.finish()`. Saída na pasta `out`: raw.webm + marks.json, que o edit.mjs
// transforma em MP4 + GIF.
//
//   import { startRecording } from "<caminho>/recorder.mjs";
//   const rec = await startRecording({ out: "/tmp/.../obs" });
//   await rec.goto("/observabilidade");   // marca o início do clipe
//   await rec.click(rec.page.getByRole("button", { name: "Hoje" }));
//   rec.waitStart(); ...espera o modelo... rec.waitEnd();   // trecho acelerado 8×
//   await rec.finish();
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

export const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export async function startRecording({
  out,
  base = process.env.BASE_URL ?? "http://localhost:3210",
  width = 1440,
  height = 900,
  theme = "light",
} = {}) {
  if (!out) throw new Error("startRecording: informe `out` (pasta de saída)");
  fs.mkdirSync(out, { recursive: true });
  const videoDir = path.join(out, "video");
  fs.rmSync(videoDir, { recursive: true, force: true });

  const browser = await launch();
  const ctx = await browser.newContext({
    viewport: { width, height },
    recordVideo: { dir: videoDir, size: { width, height } },
    colorScheme: theme,
    reducedMotion: "no-preference",
  });
  await ctx.addInitScript(installCursor);
  const page = await ctx.newPage();

  const t0 = Date.now();
  const marks = [];
  const now = () => (Date.now() - t0) / 1000;
  const mark = (label) => {
    marks.push({ t: now(), label });
    console.log(now().toFixed(1).padStart(6), label);
  };
  let started = false;

  const rec = {
    page,
    pause,
    mark,
    /** Abre uma rota (relativa a `base`). A primeira chamada marca o início do clipe. */
    async goto(route, { settle = 1500 } = {}) {
      await page.goto(new URL(route, base).toString(), { waitUntil: "networkidle" });
      await page.mouse.move(width / 2, height / 2);
      await pause(400);
      if (!started) {
        started = true;
        mark("start");
      }
      await pause(settle);
    },
    /** Começo de uma espera longa (modelo pensando). O trecho até waitEnd sai acelerado. */
    waitStart: (label = "") => mark(`wait-start${label ? `:${label}` : ""}`),
    waitEnd: (label = "") => mark(`wait-end${label ? `:${label}` : ""}`),
    async moveTo(locator, { steps = 28 } = {}) {
      await locator.scrollIntoViewIfNeeded();
      const b = await locator.boundingBox();
      if (!b) throw new Error(`moveTo: elemento sem caixa (${locator})`);
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps });
    },
    async click(locator, opts) {
      await rec.moveTo(locator, opts);
      await pause(250);
      await page.mouse.down();
      await pause(90);
      await page.mouse.up();
    },
    async type(locator, text, { delay = 28 } = {}) {
      await rec.click(locator);
      await page.keyboard.type(text, { delay });
    },
    /** Rola suavemente até o elemento ficar visível. */
    async reveal(locator, block = "center", ms = 1200) {
      await locator.evaluate((el, block) => el.scrollIntoView({ behavior: "smooth", block }), block);
      await pause(ms);
    },
    /** Rolagem suave de um contêiner (seletor CSS) até `to` px. Use "window" para a página. */
    async smoothScroll(sel, to, ms = 1600) {
      await page.evaluate(
        ([sel, to, ms]) =>
          new Promise((res) => {
            const el = sel === "window" ? document.scrollingElement : document.querySelector(sel);
            const from = el.scrollTop;
            const start = performance.now();
            const ease = (t) => 1 - Math.pow(1 - t, 3);
            const step = (n) => {
              const p = Math.min(1, (n - start) / ms);
              el.scrollTop = from + (to - from) * ease(p);
              if (p < 1) requestAnimationFrame(step);
              else res();
            };
            requestAnimationFrame(step);
          }),
        [sel, to, ms],
      );
    },
    /** Passa o mouse por pontos de um elemento (tooltips de gráfico, linhas de tabela). */
    async sweep(locator, xs = [0.2, 0.45, 0.7, 0.88], y = 0.5, wait = 650) {
      const b = await locator.boundingBox();
      for (const fx of xs) {
        await page.mouse.move(b.x + b.width * fx, b.y + b.height * y, { steps: 20 });
        await pause(wait);
      }
    },
    /** Espera `read()` parar de mudar por `quietMs` (ex.: o texto do modelo terminou de chegar). */
    async waitStable(read, quietMs = 4000, timeout = 180_000) {
      const start = Date.now();
      let last = await read();
      let since = Date.now();
      while (Date.now() - start < timeout) {
        await pause(500);
        const cur = await read();
        if (cur !== last) {
          last = cur;
          since = Date.now();
        } else if (Date.now() - since >= quietMs) return;
      }
    },
    /** Fecha o navegador e grava raw.webm + marks.json em `out`. */
    async finish() {
      mark("end");
      await pause(500); // folga: o vídeo fecha um pouco depois da marca
      const video = page.video();
      // O vídeo começa antes do relógio do roteiro. Guardamos quando ele termina para o
      // edit.mjs alinhar as marcas pela duração real do arquivo.
      const closeT = now();
      await ctx.close();
      const src = await video.path();
      const raw = path.join(out, "raw.webm");
      fs.renameSync(src, raw);
      fs.rmSync(videoDir, { recursive: true, force: true });
      fs.writeFileSync(path.join(out, "marks.json"), JSON.stringify({ video: raw, width, height, closeT, marks }, null, 2));
      await browser.close();
      console.log("gravado:", raw);
    },
  };
  return rec;
}

async function launch() {
  const args = ["--force-color-profile=srgb"];
  try {
    return await chromium.launch({ headless: true, args });
  } catch (first) {
    try {
      return await chromium.launch({ headless: true, args, channel: "chrome" });
    } catch {
      throw new Error(
        `Não achei um Chromium para o Playwright. Rode: npx playwright-core@1.56.1 install chromium\n(${first.message.split("\n")[0]})`,
      );
    }
  }
}

// Roda dentro da página: o vídeo do Playwright não mostra o mouse, então desenhamos um.
// Também esconde o indicador do Next em dev.
function installCursor() {
  const install = () => {
    if (document.getElementById("__cursor")) return;
    const c = document.createElement("div");
    c.id = "__cursor";
    c.innerHTML =
      '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.5-3.5 6.5z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    Object.assign(c.style, {
      position: "fixed",
      left: "0",
      top: "0",
      zIndex: 2147483647,
      pointerEvents: "none",
      transition: "scale 120ms",
      filter: "drop-shadow(0 1px 2px rgba(0,0,0,.35))",
    });
    const pos = window.__cursorPos || { x: -100, y: -100 };
    c.style.transform = `translate(${pos.x - 3}px,${pos.y - 2}px)`;
    document.documentElement.appendChild(c);
    const st = document.createElement("style");
    st.textContent = "nextjs-portal{display:none!important}";
    document.head.appendChild(st);
    addEventListener(
      "mousemove",
      (e) => {
        window.__cursorPos = { x: e.clientX, y: e.clientY };
        c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`;
      },
      true,
    );
    addEventListener("mousedown", () => (c.style.scale = "0.8"), true);
    addEventListener("mouseup", () => (c.style.scale = "1"), true);
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", install);
  else install();
}
