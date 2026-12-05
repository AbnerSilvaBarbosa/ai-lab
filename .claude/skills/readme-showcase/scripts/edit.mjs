// Monta o clipe final a partir de uma gravação do recorder.mjs.
//
//   node edit.mjs <pasta-da-gravação> <destino-sem-extensão> [--speed 8] [--gif-width 960] [--fps 12]
//   node edit.mjs /tmp/.../obs docs/clips/observabilidade
//
// - Corta tudo antes da marca "start" e depois de "end".
// - Trechos entre wait-start e wait-end (esperando o modelo) saem acelerados, com um selo
//   "8× mais rápido".
// - Gera <destino>.mp4 (H.264, faststart) e <destino>.gif (paleta otimizada). Se o GIF passar
//   do limite, refaz menor.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? Number(argv[i + 1]) : def;
};
const waitNote = (() => { const i = argv.indexOf("--note"); return i >= 0 ? argv[i + 1] : "esperando o modelo gratuito"; })();
const [dir, dest] = argv.filter((a, i) => !a.startsWith("--") && !argv[i - 1]?.startsWith("--"));
if (!dir || !dest) {
  console.error("uso: node edit.mjs <pasta-da-gravação> <destino-sem-extensão> [--speed 8] [--gif-width 960] [--fps 12]");
  process.exit(1);
}
const SPEED = opt("speed", 8);
const GIF_W = opt("gif-width", 960);
const GIF_FPS = opt("fps", 12);
const GIF_MAX_MB = opt("gif-max-mb", 8);

const { video, marks: rawMarks, closeT } = JSON.parse(fs.readFileSync(path.join(dir, "marks.json"), "utf8"));
const duration = Number(
  execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", video]).toString(),
);
// O vídeo do Playwright começa antes do relógio do roteiro: alinha as marcas pelo fim do arquivo.
const shift = closeT != null ? Math.max(0, duration - closeT) : 0;
const marks = rawMarks.map((m) => ({ ...m, t: m.t + shift }));
const at = (label, def) => marks.find((m) => m.label === label)?.t ?? def;
const start = at("start", 0);
const end = Math.min(at("end", duration), duration);

// Segmentos: normal / acelerado.
const segs = [];
let cur = start;
let waitFrom = null;
for (const m of marks) {
  if (m.t <= start || m.t >= end) continue;
  if (m.label.startsWith("wait-start") && waitFrom === null) {
    if (m.t > cur) segs.push({ a: cur, b: m.t, fast: false });
    waitFrom = m.t;
  } else if (m.label.startsWith("wait-end") && waitFrom !== null) {
    segs.push({ a: waitFrom, b: m.t, fast: true });
    cur = m.t;
    waitFrom = null;
  }
}
if (waitFrom !== null) segs.push({ a: waitFrom, b: end, fast: true });
else if (end > cur) segs.push({ a: cur, b: end, fast: false });

const fastCount = segs.filter((s) => s.fast).length;
const inputs = ["-i", video];
let badge = null;
if (fastCount) {
  badge = path.join(dir, `badge-${SPEED}x.png`);
  await makeBadge(badge, SPEED);
  inputs.push("-i", badge);
}

const parts = [`[0:v]split=${segs.length}${segs.map((_, i) => `[v${i}]`).join("")}`];
if (fastCount) parts.push(`[1:v]split=${fastCount}${segs.filter((s) => s.fast).map((_, i) => `[b${i}]`).join("")}`);
let bi = 0;
segs.forEach((s, i) => {
  const trim = `[v${i}]trim=${s.a.toFixed(3)}:${s.b.toFixed(3)},setpts=(PTS-STARTPTS)${s.fast ? `/${SPEED}` : ""}`;
  parts.push(s.fast ? `${trim}[f${i}];[f${i}][b${bi++}]overlay=(W-w)/2:H-h-28[s${i}]` : `${trim}[s${i}]`);
});
parts.push(`${segs.map((_, i) => `[s${i}]`).join("")}concat=n=${segs.length}:v=1:a=0,fps=30,format=yuv420p[out]`);

fs.mkdirSync(path.dirname(path.resolve(dest)), { recursive: true });
const mp4 = `${dest}.mp4`;
const gif = `${dest}.gif`;
ff([...inputs, "-filter_complex", parts.join(";\n"), "-map", "[out]", "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-movflags", "+faststart", mp4]);

// GIF: tenta a qualidade pedida; se passar do limite, reduz largura, fps e cores.
const tries = [
  { w: GIF_W, fps: GIF_FPS, colors: 160, bayer: 4 },
  { w: Math.min(GIF_W, 800), fps: 10, colors: 128, bayer: 5 },
  { w: 720, fps: 8, colors: 96, bayer: 5 },
];
for (const t of tries) {
  ff(["-i", mp4, "-vf", `fps=${t.fps},scale=${t.w}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${t.colors}:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=${t.bayer}:diff_mode=rectangle`, gif]);
  if (mb(gif) <= GIF_MAX_MB) break;
  console.log(`GIF com ${mb(gif).toFixed(1)} MB (> ${GIF_MAX_MB}); tentando menor...`);
}

const outDur = segs.reduce((acc, s) => acc + (s.b - s.a) / (s.fast ? SPEED : 1), 0);
console.log(
  JSON.stringify(
    {
      duração: `${outDur.toFixed(1)} s (gravação ${(end - start).toFixed(1)} s)`,
      acelerados: segs.filter((s) => s.fast).map((s) => `${(s.a - start).toFixed(1)}–${(s.b - start).toFixed(1)} s`),
      mp4: `${mp4} (${mb(mp4).toFixed(1)} MB)`,
      gif: `${gif} (${mb(gif).toFixed(1)} MB)`,
    },
    null,
    2,
  ),
);

function ff(args) {
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args], { stdio: "inherit" });
}
function mb(f) {
  return fs.statSync(f).size / 1024 / 1024;
}
async function makeBadge(file, speed) {
  const b = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
  const p = await b.newPage({ deviceScaleFactor: 1 });
  await p.setContent(`<html><body style="margin:0;background:transparent">
<div id="b" style="display:inline-flex;align-items:center;gap:10px;padding:10px 18px;border-radius:999px;background:rgba(17,17,24,.82);color:#fff;font:600 18px/1 -apple-system,Inter,system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25)">
<span style="font-size:16px">▶▶</span> ${speed}× mais rápido · ${waitNote}</div></body></html>`);
  await p.locator("#b").screenshot({ path: file, omitBackground: true });
  await b.close();
}
