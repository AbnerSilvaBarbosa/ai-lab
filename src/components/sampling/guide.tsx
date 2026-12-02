import { AlertTriangle } from "@untitledui/icons";
import { PARAM_DOCS, RECIPES, SAMPLING_MODEL } from "@/core/sampling/catalog";

const SDK_EXAMPLE = `import { generateText } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";

const openrouter = createOpenRouter({ apiKey: process.env.OPENROUTER_API_KEY });

// Brainstorm de nomes de curso: criativo, mas sem desandar
const { text } = await generateText({
  model: openrouter("${SAMPLING_MODEL}"),
  prompt: "Liste 5 nomes para um curso de dados.",
  temperature: 1.0,        // mais variedade (teste no seu modelo: o Nemo desanda em 1,2)
  topP: 0.95,              // corta a cauda de tokens absurdos
  presencePenalty: 0.6,    // empurra para ideias novas
  maxOutputTokens: 200,    // teto da resposta
  seed: 42,                // reproduzível (quando o provedor garante)
  stopSequences: ["6."],   // não passa do 5º item
  providerOptions: {
    // o que o AI SDK não tem nome próprio vai direto no corpo do pedido
    openrouter: { min_p: 0.05, repetition_penalty: 1.05 },
  },
});`;

const JSON_EXAMPLE = `POST https://openrouter.ai/api/v1/chat/completions
{
  "model": "${SAMPLING_MODEL}",
  "messages": [{ "role": "user", "content": "Gere o SQL: quantos alunos temos?" }],
  "temperature": 0,
  "max_tokens": 200,
  "provider": { "require_parameters": true }
}`;

export function Guide() {
  return (
    <section className="space-y-4">
      <div className="surface rounded-2xl px-5 py-4">
        <h2 className="text-md font-semibold text-primary">3. Cada parâmetro</h2>
        <p className="mt-0.5 max-w-3xl text-sm text-tertiary">
          Nome na API do OpenRouter (JSON) e no AI SDK, intervalo, o que faz, quando usar e um exemplo do dia a dia da Escola Online.
        </p>
        <div className="mt-4 grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {PARAM_DOCS.map((p) => (
            <article key={p.key} className="surface-inset flex flex-col gap-2 rounded-xl px-4 py-3">
              <header className="flex flex-wrap items-baseline justify-between gap-x-2">
                <h3 className="text-sm font-semibold text-primary">{p.label}</h3>
                <span className="text-[11px] text-quaternary">
                  {p.range} · padrão {p.default}
                </span>
              </header>
              <p className="flex flex-wrap gap-1.5 text-[11px]">
                <code className="rounded bg-primary px-1.5 py-px font-mono text-secondary ring-1 ring-secondary">{p.key}</code>
                <code className="rounded bg-primary px-1.5 py-px font-mono text-tertiary ring-1 ring-secondary">
                  {p.sdk ? `AI SDK: ${p.sdk}` : "AI SDK: providerOptions.openrouter"}
                </code>
              </p>
              <p className="text-sm text-secondary">{p.what}</p>
              <p className="text-sm text-tertiary">
                <span className="font-semibold text-secondary">Quando usar: </span>
                {p.when}
              </p>
              {p.example !== "—" && (
                <p className="mt-auto rounded-lg bg-primary px-3 py-2 text-xs text-tertiary ring-1 ring-secondary">
                  <span className="font-semibold text-secondary">Exemplo: </span>
                  {p.example}
                </p>
              )}
            </article>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="surface rounded-2xl px-5 py-4">
          <h2 className="text-md font-semibold text-primary">Receitas por tarefa</h2>
          <p className="mt-0.5 text-sm text-tertiary">Pontos de partida. Teste no seu prompt e ajuste.</p>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-quaternary">
                <th className="py-1.5 pr-3 font-medium">Tarefa</th>
                <th className="py-1.5 pr-3 font-medium">Parâmetros</th>
                <th className="py-1.5 font-medium">Por quê</th>
              </tr>
            </thead>
            <tbody>
              {RECIPES.map((r) => (
                <tr key={r.task} className="border-t border-secondary align-top">
                  <td className="py-2 pr-3 font-medium text-primary">{r.task}</td>
                  <td className="py-2 pr-3 font-mono text-xs text-secondary">{r.params}</td>
                  <td className="py-2 text-tertiary">{r.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="surface space-y-3 rounded-2xl px-5 py-4">
          <h2 className="text-md font-semibold text-primary">Cuidados</h2>
          <Warn>
            <strong>Nem todo modelo aceita tudo.</strong> Pela documentação do OpenRouter, o Claude Sonnet 5 e o Opus 4.7 ignoram{" "}
            <code>temperature</code>, <code>top_p</code> e <code>top_k</code> sem dar erro: o pedido funciona, mas o parâmetro não faz
            nada. Neles quem controla é o esforço (<code>verbosity</code> / <code>reasoning.effort</code>). A OpenAI não tem{" "}
            <code>top_k</code> nem <code>min_p</code>.
          </Warn>
          <Warn>
            <strong>A faixa boa muda de modelo para modelo.</strong> Os números das receitas são um ponto de partida. No nosso teste, o Mistral
            Nemo já soltou texto sem sentido com <code>temperature</code> 1,2, e a Mistral recomenda temperatura baixa (perto de 0,3) para
            ele. Antes de fixar um valor, gere algumas vezes no modelo que você vai usar.
          </Warn>
          <Warn>
            <strong>Parâmetro ignorado não avisa.</strong> No OpenRouter, mande{" "}
            <code>provider: {"{"} require_parameters: true {"}"}</code> para só usar provedores que aceitam todos os parâmetros do pedido. Esta
            tela faz isso.
          </Warn>
          <Warn>
            <strong>Sem o campo, vale o padrão do provedor.</strong> O OpenRouter não injeta valores: se você não mandar{" "}
            <code>temperature</code>, cada provedor usa o dele (que pode não ser 1).
          </Warn>
          <Warn>
            <strong>Temperatura 0 não é garantia de resposta idêntica.</strong> Lotes e GPUs diferentes mudam as contas um pouquinho. Para
            testes, some <code>seed</code>.
          </Warn>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Code title="No código (AI SDK, como o chat do lab)" code={SDK_EXAMPLE} />
        <Code title="Direto na API do OpenRouter" code={JSON_EXAMPLE} />
      </div>
    </section>
  );
}

function Warn({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 text-sm text-tertiary [&_code]:font-mono [&_code]:text-[12px] [&_code]:text-secondary">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-fg-warning-primary" />
      <span>{children}</span>
    </p>
  );
}

function Code({ title, code }: { title: string; code: string }) {
  return (
    <div className="surface rounded-2xl px-5 py-4">
      <h2 className="text-sm font-semibold text-primary">{title}</h2>
      <pre className="surface-inset mt-2 overflow-x-auto rounded-xl px-4 py-3 font-mono text-[12px] leading-relaxed text-secondary">{code}</pre>
    </div>
  );
}
