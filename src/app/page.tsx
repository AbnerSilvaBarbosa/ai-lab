import { Activity, ArrowRight, Cursor03, Database01, Image01, LayersThree01, MessageChatCircle, Route, Scales02, Server01, Sliders04 } from "@untitledui/icons";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Badge, BadgeWithDot } from "@/components/base/badges/badges";
import { FeaturedIcon } from "@/components/foundations/featured-icon/featured-icon";
import { getSchema } from "@/core/data/schema";
import { ENGINES } from "@/core/engines-catalog";

const EXPERIMENTS = [
  {
    href: "/assistant-ui",
    name: "assistant-ui",
    icon: MessageChatCircle,
    tag: "Chat gera a interface",
    body: "Chat-first. O modelo escolhe ferramentas (showChart, showKpis, showTable) e o resultado vira componente React dentro da conversa.",
    stack: ["@assistant-ui/react", "@assistant-ui/ai-sdk", "Recharts"],
  },
  {
    href: "/ui-sdk",
    name: "ui-sdk",
    icon: Cursor03,
    tag: "Agente opera a interface",
    body: "App-first. O painel já existe, feito com componentes ui-sdk. O modelo lê e mexe nos controles pela ponte de agente (snapshot / act / query).",
    stack: ["@ui-sdk/react", "@ai-sdk/react", "Recharts"],
  },
];

export default function Home() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 pt-[calc(var(--header-h)+2.5rem)] pb-16">
        <div className="animate-rise flex flex-col items-center text-center">
          <BadgeWithDot type="modern" color="brand" size="md">
            Laboratório de frameworks de IA
          </BadgeWithDot>
          <h1 className="mt-5 max-w-3xl text-display-md font-semibold tracking-tight text-primary md:text-display-lg">
            Teste bibliotecas de IA lado a lado
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-tertiary">
            Geração de interface no front e engines de agente no backend, sobre a mesma base de dados (ClickHouse) e o
            mesmo provedor (OpenRouter, modelos gratuitos).
          </p>
        </div>

        <SectionTitle>Experimentos de front</SectionTitle>
        <div className="stagger grid gap-4 md:grid-cols-2">
          {EXPERIMENTS.map((e) => (
            <Link
              key={e.href}
              href={e.href}
              className="glass pressable group flex flex-col rounded-2xl p-6 outline-brand focus-visible:outline-2"
            >
              <div className="flex items-start justify-between gap-4">
                <FeaturedIcon icon={e.icon} color="brand" theme="gradient" size="lg" />
                <Badge type="pill-color" color="brand" size="sm">
                  {e.tag}
                </Badge>
              </div>
              <h3 className="mt-5 flex items-center gap-2 text-xl font-semibold text-primary">
                {e.name}
                <ArrowRight className="size-5 text-quaternary transition group-hover:translate-x-1 group-hover:text-brand-secondary" />
              </h3>
              <p className="mt-2 text-md text-tertiary">{e.body}</p>
              <div className="mt-5 flex flex-wrap gap-1.5">
                {e.stack.map((s) => (
                  <Badge key={s} type="modern" color="gray" size="sm" className="font-mono">
                    {s}
                  </Badge>
                ))}
              </div>
            </Link>
          ))}
        </div>

        <SectionTitle>Engines de backend</SectionTitle>
        <div className="surface flex flex-col gap-5 rounded-2xl p-6 md:flex-row md:items-center">
          <FeaturedIcon icon={Server01} color="gray" theme="modern" size="lg" />
          <div className="flex-1">
            <p className="text-md font-semibold text-primary">Uma rota, vários engines</p>
            <p className="mt-1 text-sm text-tertiary">
              Troque no seletor da barra lateral ou pela variável <code className="font-mono text-secondary">AI_ENGINE</code>.
              Todos passam por <code className="font-mono text-secondary">/api/chat</code> e devolvem o mesmo protocolo de
              stream.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {ENGINES.map((e) => (
              <BadgeWithDot key={e.id} type="pill-color" color={e.ready ? "success" : "gray"} size="md">
                {e.label}
              </BadgeWithDot>
            ))}
          </div>
        </div>

        <SectionTitle>Roteamento multi-modelo</SectionTitle>
        <Link
          href="/roteamento"
          className="glass pressable group flex flex-col gap-5 rounded-2xl p-6 outline-brand focus-visible:outline-2 md:flex-row md:items-center"
        >
          <FeaturedIcon icon={Route} color="brand" theme="gradient" size="lg" />
          <div className="flex-1">
            <p className="flex items-center gap-2 text-md font-semibold text-primary">
              OpenRouter escolhendo o provedor e o modelo: mais barato, mais rápido ou automático
              <ArrowRight className="size-5 text-quaternary transition group-hover:translate-x-1 group-hover:text-brand-secondary" />
            </p>
            <p className="mt-1 text-sm text-tertiary">
              O mesmo prompt em 12 estratégias de roteamento ao mesmo tempo, com quem atendeu, o custo real, o tempo até o primeiro
              token e a lista de candidatos que o OpenRouter considerou.
            </p>
          </div>
        </Link>

        <SectionTitle>Parâmetros de geração</SectionTitle>
        <Link
          href="/parametros"
          className="glass pressable group flex flex-col gap-5 rounded-2xl p-6 outline-brand focus-visible:outline-2 md:flex-row md:items-center"
        >
          <FeaturedIcon icon={Sliders04} color="brand" theme="gradient" size="lg" />
          <div className="flex-1">
            <p className="flex items-center gap-2 text-md font-semibold text-primary">
              Temperatura, top-p, top-k, min-p e penalidades: o que cada um faz
              <ArrowRight className="size-5 text-quaternary transition group-hover:translate-x-1 group-hover:text-brand-secondary" />
            </p>
            <p className="mt-1 text-sm text-tertiary">
              As probabilidades reais do próximo token mudando enquanto você mexe nos controles, o mesmo prompt gerado com 6 configurações
              lado a lado e um guia com receitas e exemplos de código.
            </p>
          </div>
        </Link>

        <SectionTitle>Frameworks: AI SDK × Mastra × LangChain</SectionTitle>
        <Link
          href="/frameworks"
          className="glass pressable group flex flex-col gap-5 rounded-2xl p-6 outline-brand focus-visible:outline-2 md:flex-row md:items-center"
        >
          <FeaturedIcon icon={LayersThree01} color="brand" theme="gradient" size="lg" />
          <div className="flex-1">
            <p className="flex items-center gap-2 text-md font-semibold text-primary">
              O mesmo problema em três frameworks, em 10 níveis
              <ArrowRight className="size-5 text-quaternary transition group-hover:translate-x-1 group-hover:text-brand-secondary" />
            </p>
            <p className="mt-1 text-sm text-tertiary">
              Chat, saída estruturada e agent com tools rodando lado a lado no mesmo modelo, com acerto, p50/p95, tokens, custo, linhas de código e notas de DX. Os níveis 4 a 10 (memória, RAG, workflows, multi-agente, stress) vêm a seguir.
            </p>
          </div>
        </Link>

        <SectionTitle>Modelos de decisão</SectionTitle>
        <Link
          href="/decisoes"
          className="glass pressable group flex flex-col gap-5 rounded-2xl p-6 outline-brand focus-visible:outline-2 md:flex-row md:items-center"
        >
          <FeaturedIcon icon={Scales02} color="brand" theme="gradient" size="lg" />
          <div className="flex-1">
            <p className="flex items-center gap-2 text-md font-semibold text-primary">
              Laya × Kev × Jev × LLM: quem decide melhor e mais rápido
              <ArrowRight className="size-5 text-quaternary transition group-hover:translate-x-1 group-hover:text-brand-secondary" />
            </p>
            <p className="mt-1 text-sm text-tertiary">
              Uma corrida de triagem de mensagens de alunos: modelos de decisão abertos rodando na sua máquina contra um LLM, com
              probabilidades, acerto pelo gabarito e o que iria para revisão.
            </p>
          </div>
        </Link>

        <SectionTitle>Geração de imagem</SectionTitle>
        <Link
          href="/imagens"
          className="glass pressable group flex flex-col gap-5 rounded-2xl p-6 outline-brand focus-visible:outline-2 md:flex-row md:items-center"
        >
          <FeaturedIcon icon={Image01} color="brand" theme="gradient" size="lg" />
          <div className="flex-1">
            <p className="flex items-center gap-2 text-md font-semibold text-primary">
              Imagens de graça: modelo aberto no seu Mac × nuvem grátis
              <ArrowRight className="size-5 text-quaternary transition group-hover:translate-x-1 group-hover:text-brand-secondary" />
            </p>
            <p className="mt-1 text-sm text-tertiary">
              Z-Image-Turbo rodando local com mflux (MLX) lado a lado com a cota grátis da Cloudflare e o Pollinations: mesmo prompt,
              tempo e memória de cada um.
            </p>
          </div>
        </Link>

        <SectionTitle>Observabilidade</SectionTitle>
        <Link
          href="/observabilidade"
          className="glass pressable group flex flex-col gap-5 rounded-2xl p-6 outline-brand focus-visible:outline-2 md:flex-row md:items-center"
        >
          <FeaturedIcon icon={Activity} color="brand" theme="gradient" size="lg" />
          <div className="flex-1">
            <p className="flex items-center gap-2 text-md font-semibold text-primary">
              Tokens, custo e tempo de cada chamada
              <ArrowRight className="size-5 text-quaternary transition group-hover:translate-x-1 group-hover:text-brand-secondary" />
            </p>
            <p className="mt-1 text-sm text-tertiary">
              Telemetria do AI SDK 7 gravada no ClickHouse: passos, ferramentas, linha do tempo e quanto custaria num modelo pago.
            </p>
          </div>
        </Link>

        <SectionTitle>Base de dados · escola</SectionTitle>
        <Suspense fallback={<p className="text-sm text-tertiary">Lendo o ClickHouse…</p>}>
          <Tables />
        </Suspense>
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h2 className="mt-14 mb-4 text-sm font-semibold tracking-wide text-quaternary uppercase">{children}</h2>;
}

async function Tables() {
  await connection(); // dados ao vivo: não pré-renderizar no build
  const tables = await getSchema().catch(() => null);
  if (!tables) {
    return (
      <div className="surface rounded-2xl px-5 py-4 text-sm text-warning-primary">
        ClickHouse fora do ar. Rode <code className="font-mono">docker compose up -d</code> na pasta do projeto.
      </div>
    );
  }
  return (
    <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {tables.map((t) => (
        <div key={t.name} className="surface rounded-2xl p-5">
          <div className="flex items-center gap-3">
            <FeaturedIcon icon={Database01} color="brand" theme="light" size="sm" />
            <h3 className="font-mono text-md font-semibold text-primary">{t.name}</h3>
            <Badge type="pill-color" color="gray" size="sm" className="ml-auto tabular-nums">
              {t.rows.toLocaleString("pt-BR")}
            </Badge>
          </div>
          <p className="mt-3 text-sm text-tertiary">{t.comment}</p>
          <p className="mt-3 font-mono text-xs leading-relaxed text-quaternary">{t.columns.map((c) => c.name).join(" · ")}</p>
        </div>
      ))}
    </div>
  );
}
