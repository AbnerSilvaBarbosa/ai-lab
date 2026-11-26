"use client";

import { BookOpen01, ChevronDown, Database01, GitBranch01, Tag01, Beaker02 } from "@untitledui/icons";
import { useEffect, useState, type FC, type ReactNode } from "react";

/*
 * Explicação da prática de versionar prompts, com base em Langfuse (Prompt Management),
 * Maxim (Prompt Versioning Best Practices) e Insyrge (Prompt Versioning Workflow).
 * Fica aberta na primeira visita; depois lembra se a pessoa fechou.
 */

const KEY = "ai-lab:prompts-guide-open";

const SOURCES = [
  { href: "https://langfuse.com/docs/prompt-management/overview", label: "Langfuse · Prompt Management" },
  { href: "https://langfuse.com/docs/prompt-and-skill-management/concepts", label: "Langfuse · versões e rótulos" },
  { href: "https://www.getmaxim.ai/articles/prompt-versioning-best-practices-for-ai-engineering-teams/", label: "Maxim · boas práticas" },
  { href: "https://insyrge.com/blogs/prompt-versioning-workflow", label: "Insyrge · prompt no Git" },
];

export function PromptGuide() {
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
          <span className="block text-md font-semibold text-primary">Como funciona o versionamento de prompts</span>
          <span className="block text-sm text-tertiary">Onde o prompt fica, como versionar, testar e publicar sem medo de quebrar o chat.</span>
        </span>
        <ChevronDown className={`size-5 shrink-0 text-quaternary transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="animate-rise space-y-5 border-t border-secondary/70 px-5 pt-4 pb-5">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Card icon={GitBranch01} title="Onde o prompt mora">
              Há duas escolas. <b>No Git</b>, o prompt é código: muda por pull request, passa por testes e sai no deploy. <b>Num registro</b>{" "}
              (Langfuse, PromptLayer, Braintrust ou um banco seu), o app busca o prompt na hora e quem não programa consegue mudar sem
              deploy. Muita gente usa as duas: o texto do código fica como reserva.
            </Card>
            <Card icon={Tag01} title="Versões e rótulos">
              Cada mudança vira uma <b>versão nova e imutável</b> (v1, v2, v3…), com uma nota dizendo o que mudou. Um <b>rótulo</b> como{" "}
              <code className="font-mono text-secondary">production</code> aponta para a versão em uso, e o app lê o rótulo, não um número.
              Publicar é mover o rótulo. <b>Rollback</b> é mover o rótulo de volta.
            </Card>
            <Card icon={Beaker02} title="Testar antes de publicar">
              O resultado de um LLM varia, então uma mudança só é melhor se melhora num conjunto de perguntas. O fluxo é: testar o
              rascunho no <b>sandbox</b>, com os dados e as ferramentas reais, ao lado da versão de produção, com as mesmas perguntas.
              Muitos times automatizam isso com avaliações (evals).
            </Card>
            <Card icon={Database01} title="Ligar execução à versão">
              Cada execução grava a versão do prompt que usou. Assim dá para comparar tokens, tempo e erros por versão e saber se uma
              mudança piorou alguma coisa. Sem isso, você não sabe qual texto gerou cada resposta.
            </Card>
          </div>

          <div className="surface-inset rounded-xl px-4 py-3.5">
            <p className="text-sm font-semibold text-primary">Como está montado aqui</p>
            <ol className="mt-2 grid gap-x-6 gap-y-1.5 text-sm text-tertiary md:grid-cols-2">
              <Step n={1}>
                A <b>v1 nasce do código</b> (<code className="font-mono text-xs">src/core/scenarios</code>). Se o ClickHouse cair, o chat usa
                esse texto.
              </Step>
              <Step n={2}>
                Você escolhe <b>onde o prompt mora</b>: o nosso ClickHouse, o Langfuse (local, Docker), o PromptLayer ou o Braintrust
                (nuvem). A tela e o chat falam com todos pela mesma interface.
              </Step>
              <Step n={3}>
                O prompt é um <b>template</b>: <code className="font-mono text-xs">{"{{banco}}"}</code>,{" "}
                <code className="font-mono text-xs">{"{{hoje}}"}</code> e <code className="font-mono text-xs">{"{{controles}}"}</code> são
                preenchidos na hora, com o schema e a data atuais.
              </Step>
              <Step n={4}>Edite, rode no sandbox (produção × rascunho), salve com uma nota e publique.</Step>
              <Step n={5}>
                O chat (assistant-ui e ui-sdk) lê o rótulo <code className="font-mono text-xs">production</code> a cada pedido, com cache de 5 s.
              </Step>
              <Step n={6}>
                Cada execução vai para a <b>Observabilidade</b> com a versão do prompt e a origem (chat ou sandbox).
              </Step>
            </ol>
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

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-2 [&_b]:font-semibold [&_b]:text-secondary">
      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-brand-primary_alt text-xs font-semibold text-brand-secondary tabular-nums">
        {n}
      </span>
      <span>{children}</span>
    </li>
  );
}
