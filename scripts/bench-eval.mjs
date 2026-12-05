#!/usr/bin/env node
/*
 * Evals da bancada /frameworks, para rodar no CI (e local). Chama o app já de pé (BENCH_URL) e falha
 * (exit 1) se algum framework ficar abaixo do mínimo.
 *
 *   node scripts/bench-eval.mjs --suite mock   # nível 10 com o modelo simulado: grátis, roda em todo PR
 *   node scripts/bench-eval.mjs --suite real   # casos com gabarito dos níveis 2, 3, 5 e 9 num modelo de verdade
 *
 * Variáveis: BENCH_URL (padrão http://localhost:3000), BENCH_MODEL (suíte real; padrão DeepSeek V4.1 Flash pelo Go),
 * BENCH_MIN (acerto mínimo da suíte real, padrão 0.7).
 */

const URL_BASE = process.env.BENCH_URL ?? "http://localhost:3000";
const suite = process.argv.includes("--suite") ? process.argv[process.argv.indexOf("--suite") + 1] : "mock";
const FRAMEWORKS = ["ai-sdk", "mastra", "langchain"];

const post = async (path, body) => {
  const res = await fetch(`${URL_BASE}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${path} respondeu ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
};

const failures = [];

if (suite === "mock") {
  // Carga com falhas injetadas. Com 10% de falha e 2 retries, uma execução cai quando o modelo falha 3 vezes
  // seguidas (≈0,4% por execução): exigir 30/30 deixaria o CI instável. O mínimo é 28/30, e nenhuma duplicata.
  const MIN_OK = 28;
  for (const framework of FRAMEWORKS) {
    const r = await post("/api/bench/stress", { framework, model: "mock/f10", total: 30, concurrency: 30, toolFailRate: 0.1 });
    const line = `${framework.padEnd(10)} ${r.ok}/${r.total} ok · p95 ${r.p95} ms · ${r.duplicates} duplicatas`;
    console.log(line);
    if (r.ok < MIN_OK || r.duplicates > 0) failures.push(`${line} · erros: ${JSON.stringify(r.errors)}`);
  }
} else if (suite === "real") {
  const model = process.env.BENCH_MODEL ?? "opencode-go/deepseek-v4.1-flash";
  const min = Number(process.env.BENCH_MIN ?? 0.7);
  const CASES = {
    2: ["v01", "v08", "v15", "v43", "v44", "v47"],
    3: ["mrr-nov", "ativos", "pro", "erro"],
    5: ["r01", "r03", "r06", "r22", "r29"],
    9: ["fin", "mkt", "sup", "fora"],
  };
  for (const framework of FRAMEWORKS) {
    let ok = 0;
    let n = 0;
    for (const [level, ids] of Object.entries(CASES)) {
      for (const caseId of ids) {
        const r = await post("/api/bench/run", { framework, level: Number(level), caseId, model });
        n++;
        if (r.ok) ok++;
        else console.log(`  ✗ ${framework} nível ${level} ${caseId}: ${r.error ?? r.why}`);
      }
    }
    const line = `${framework.padEnd(10)} ${ok}/${n} ok (${Math.round((ok / n) * 100)}%, mínimo ${Math.round(min * 100)}%)`;
    console.log(line);
    if (ok / n < min) failures.push(line);
  }
} else {
  console.error(`suíte desconhecida: ${suite} (use mock ou real)`);
  process.exit(2);
}

if (failures.length) {
  console.error(`\nFalhou:\n${failures.join("\n")}`);
  process.exit(1);
}
console.log("\nEvals ok.");
