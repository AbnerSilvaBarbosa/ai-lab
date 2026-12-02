"use client";

import { Activity, BookOpen01, ChevronDown, Database01, LinkExternal01, Server01, ShieldTick } from "@untitledui/icons";
import { useEffect, useState, type FC, type ReactNode } from "react";

/*
 * Explicação de trace de IA: onde nasce, quem coleta, onde fica guardado e quais
 * ferramentas mostram (esta tela, Arize Phoenix, AI SDK DevTools, Langfuse, nuvem).
 * Fica aberta na primeira visita; depois lembra se a pessoa fechou.
 */

const KEY = "ai-lab:obs-guide-open";

const SOURCES = [
  { href: "https://ai-sdk.dev/docs/ai-sdk-core/telemetry", label: "AI SDK · Telemetry" },
  { href: "https://opentelemetry.io/docs/specs/semconv/gen-ai/", label: "OpenTelemetry · GenAI" },
  { href: "https://arize.com/docs/phoenix", label: "Arize Phoenix" },
  { href: "https://langfuse.com/docs/observability/overview", label: "Langfuse · tracing" },
];

const FLOW: [string, string, ReactNode][] = [
  [
    "1",
    "Nasce no servidor",
    <>
      A chamada ao modelo roda na rota <code>/api/chat</code>. O navegador nunca fala com o modelo nem vê a chave: recebe só a resposta e
      os metadados que mandamos.
    </>,
  ],
  [
    "2",
    "O AI SDK coleta",
    <>
      A telemetria do AI SDK 7 avisa cada momento (<code>onStart</code>, <code>onStepEnd</code>, <code>onToolExecutionEnd</code>,{" "}
      <code>onEnd</code>). Ele <b>não tem tela nem banco</b>: só entrega os eventos.
    </>,
  ],
  [
    "3",
    "Integrações levam",
    <>
      Cada integração em <code>telemetry.integrations</code> recebe os mesmos eventos: a nossa (ClickHouse), o DevTools e o Phoenix (por
      OpenTelemetry).
    </>,
  ],
  [
    "4",
    "Um banco guarda, uma tela mostra",
    <>
      ClickHouse → esta tela. Postgres → Phoenix. Arquivos em <code>.devtools/</code> → DevTools. Tudo na nossa infra.
    </>,
  ],
];

type Tool = { name: string; where: string; store: string; best: string; link?: { href: string; label: string }; off?: string };

export function ObservabilityGuide({ phoenixUrl }: { phoenixUrl?: string }) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- preferência salva só existe no navegador
      if (localStorage.getItem(KEY) === "0") setOpen(false);
    } catch {}
  }, []);

  const toggle = () => {
    setOpen((v) => {
      try {
        localStorage.setItem(KEY, v ? "0" : "1");
      } catch {}
      return !v;
    });
  };

  const tools: Tool[] = [
    {
      name: "Esta tela",
      where: "o próprio lab",
      store: "ClickHouse (ai_obs, apaga após 90 dias)",
      best: "Números do dia, custo real do OpenRouter e \"se fosse pago\", versão do prompt, ferramentas do navegador.",
    },
    {
      name: "Arize Phoenix",
      where: "Docker local (phoenix/)",
      store: "Postgres",
      best: "O trace em árvore, sessões (a conversa inteira), filtros por metadado, datasets e avaliações.",
      ...(phoenixUrl
        ? { link: { href: phoenixUrl, label: phoenixUrl.replace(/^https?:\/\//, "") } }
        : { off: "desligado: preencha PHOENIX_COLLECTOR_ENDPOINT" }),
    },
    {
      name: "AI SDK DevTools",
      where: "só em desenvolvimento",
      store: "arquivos em .devtools/",
      best: "O pedido e a resposta crus de cada chamada, para depurar. Rode npm run devtools.",
      link: { href: "http://localhost:4983", label: "localhost:4983" },
    },
    {
      name: "Langfuse",
      where: "Docker local (langfuse/)",
      store: "ClickHouse + Postgres + MinIO + Redis",
      best: "No lab, hoje, só guarda os prompts (/prompts). Também recebe traces por OpenTelemetry.",
    },
    {
      name: "LangSmith, Braintrust, Helicone",
      where: "nuvem",
      store: "no servidor deles",
      best: "Mais rápido de ligar, mas os prompts e as respostas saem da nossa infra.",
    },
  ];

  return (
    <section className="surface overflow-hidden rounded-2xl">
      <button
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-5 py-4 text-left outline-brand focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-primary_alt text-brand-secondary">
          <BookOpen01 className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-md font-semibold text-primary">Como funciona o trace de IA</span>
          <span className="block text-sm text-tertiary">Onde nasce, quem coleta, onde fica guardado e quais ferramentas mostram.</span>
        </span>
        <ChevronDown className={`size-5 shrink-0 text-quaternary transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="animate-rise space-y-5 border-t border-secondary/70 px-5 pt-4 pb-5 [&_code]:font-mono [&_code]:text-[12px] [&_code]:text-secondary">
          <ol className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">
            {FLOW.map(([n, t, d]) => (
              <li key={n} className="surface-inset flex gap-3 rounded-xl px-4 py-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-solid text-xs font-bold text-white">{n}</span>
                <span>
                  <span className="block text-sm font-semibold text-primary">{t}</span>
                  <span className="text-sm text-tertiary [&_b]:font-semibold [&_b]:text-secondary">{d}</span>
                </span>
              </li>
            ))}
          </ol>

          <div className="grid gap-3 md:grid-cols-3">
            <Card icon={Activity} title="Trace, span e sessão">
              Um <b>trace</b> é uma pergunta inteira. Dentro dele, cada pedaço é um <b>span</b>: o agente, cada passo, cada chamada ao modelo,
              cada ferramenta. Cada span leva tempo, tokens, custo, entrada e saída. Uma <b>sessão</b> junta os traces de uma mesma conversa.
            </Card>
            <Card icon={Database01} title="ClickHouse ou Postgres?">
              Os dois servem. <b>Postgres</b> aguenta bem até dezenas de milhões de linhas e quase todo projeto já tem. O <b>ClickHouse</b>{" "}
              guarda por coluna e soma bilhões de linhas rápido, além de apagar dado velho sozinho (<code>TTL</code>). Comece pelo que você já
              tem e troque quando os gráficos ficarem lentos. Aqui tem os dois: ClickHouse nesta tela, Postgres no Phoenix.
            </Card>
            <Card icon={ShieldTick} title="Cuidados com os dados">
              O trace guarda <b>prompt e resposta</b>, então guarde onde você guardaria os dados dos alunos. Para o Phoenix só vão 5 chaves de
              contexto escolhidas, e os <b>cabeçalhos HTTP nunca</b>, porque podem levar a chave do OpenRouter. Para não gravar o texto, use{" "}
              <code>recordInputs: false</code> e <code>recordOutputs: false</code>.
            </Card>
          </div>

          {/* Celular: um cartão por ferramenta. Daqui pra cima: tabela. */}
          <ul className="grid gap-2.5 md:hidden">
            {tools.map((t) => (
              <li key={t.name} className="surface-inset rounded-xl px-4 py-3 text-sm">
                <p className="font-semibold text-primary">{t.name}</p>
                <p className="mt-0.5 text-xs text-quaternary">
                  {t.where} · {t.store}
                </p>
                <p className="mt-1.5 text-tertiary">{t.best}</p>
                {t.link ? <ToolLink {...t.link} /> : t.off && <p className="mt-1.5 text-xs text-quaternary">{t.off}</p>}
              </li>
            ))}
          </ul>

          <div className="surface-inset hidden overflow-x-auto rounded-xl md:block">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="text-left text-xs text-quaternary">
                  <th className="px-4 py-2 font-medium">Ferramenta</th>
                  <th className="px-3 py-2 font-medium">Onde roda</th>
                  <th className="px-3 py-2 font-medium">Guarda em</th>
                  <th className="px-3 py-2 font-medium">Melhor para</th>
                  <th className="px-4 py-2 font-medium">Abrir</th>
                </tr>
              </thead>
              <tbody>
                {tools.map((t) => (
                  <tr key={t.name} className="border-t border-secondary align-top">
                    <td className="px-4 py-2.5 font-semibold whitespace-nowrap text-primary">{t.name}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-secondary">{t.where}</td>
                    <td className="px-3 py-2.5 text-secondary">{t.store}</td>
                    <td className="px-3 py-2.5 text-tertiary">{t.best}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      {t.link ? (
                        <ToolLink {...t.link} />
                      ) : (
                        <span className="text-xs text-quaternary">{t.off ?? "—"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="surface-inset flex gap-3 rounded-xl px-4 py-3.5">
            <Server01 className="mt-0.5 size-4 shrink-0 text-brand-secondary" />
            <p className="text-sm leading-relaxed text-tertiary [&_b]:font-semibold [&_b]:text-secondary">
              <b>Num servidor (VPS, Coolify)</b>, é o mesmo desenho: sobe o ClickHouse e/ou o Phoenix com os mesmos{" "}
              <code>docker-compose.yml</code>, troca as senhas de dev por senhas de verdade, não expõe as portas dos bancos e aponta{" "}
              <code>PHOENIX_COLLECTOR_ENDPOINT</code> e <code>PHOENIX_API_KEY</code> para o servidor. O trace continua na nossa infra.
            </p>
          </div>

          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-quaternary">
            Fontes:
            {SOURCES.map((s) => (
              <a key={s.href} href={s.href} target="_blank" rel="noreferrer" className="font-medium text-brand-secondary hover:underline">
                {s.label}
              </a>
            ))}
          </p>
        </div>
      )}
    </section>
  );
}

function ToolLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="mt-1.5 inline-flex items-center gap-1 font-semibold text-brand-secondary outline-brand hover:underline focus-visible:outline-2 md:mt-0"
    >
      {label}
      <LinkExternal01 className="size-3.5" />
    </a>
  );
}

function Card({ icon: Icon, title, children }: { icon: FC<{ className?: string }>; title: string; children: ReactNode }) {
  return (
    <div className="surface-inset rounded-xl px-4 py-3.5">
      <p className="flex items-center gap-2 text-sm font-semibold text-primary">
        <Icon className="size-4 text-brand-secondary" />
        {title}
      </p>
      <p className="mt-1.5 text-sm leading-relaxed text-tertiary [&_b]:font-semibold [&_b]:text-secondary">{children}</p>
    </div>
  );
}
