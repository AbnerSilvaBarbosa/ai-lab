// Tira N quadros espalhados de um vídeo e junta numa grade, para conferir o clipe sem assistir.
//   node frames.mjs docs/clips/observabilidade.mp4 [n=6] → <arquivo>-frames.png (na pasta do vídeo, ou --out)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [file, nArg] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const outIdx = process.argv.indexOf("--out");
if (!file) {
  console.error("uso: node frames.mjs <vídeo> [n=6] [--out grade.png]");
  process.exit(1);
}
const n = Number(nArg ?? 6);
const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString());
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "frames-"));
const shots = [];
for (let i = 0; i < n; i++) {
  const t = ((i + 0.5) * dur) / n;
  const f = path.join(tmp, `${i}.png`);
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-ss", t.toFixed(2), "-i", file, "-frames:v", "1", "-vf", "scale=720:-1", f]);
  shots.push(f);
}
const cols = 2;
const rows = Math.ceil(n / cols);
const out = outIdx > 0 ? process.argv[outIdx + 1] : file.replace(/\.[^.]+$/, "") + "-frames.png";
// xstack: coluna 0 em x=0, coluna 1 em x=w0; linha k em y = h0 somado k vezes.
const lay = shots
  .map((_, i) => {
    const row = Math.floor(i / cols);
    return `${i % cols === 0 ? "0" : "w0"}_${row === 0 ? "0" : Array(row).fill("h0").join("+")}`;
  })
  .join("|");
execFileSync("ffmpeg", [
  "-loglevel", "error", "-y",
  ...shots.flatMap((s) => ["-i", s]),
  "-filter_complex", `${shots.map((_, i) => `[${i}:v]`).join("")}xstack=inputs=${n}:layout=${lay}:fill=white`,
  out,
]);
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${out} (${n} quadros de ${dur.toFixed(1)} s, ${cols}×${rows})`);
