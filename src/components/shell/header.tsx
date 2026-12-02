"use client";

import { Stars02 } from "@untitledui/icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { Select } from "@/components/base/select/select";
import { ENGINES } from "@/core/engines-catalog";
import { MODELS } from "@/core/models";
import { updateSettings, useSettings } from "@/lib/settings-store";
import { NavTabs } from "./nav-tabs";
import { ThemeToggle } from "./theme-toggle";

const NAV = [
  { href: "/", label: "Início" },
  { href: "/assistant-ui", label: "assistant-ui" },
  { href: "/ui-sdk", label: "ui-sdk" },
  { href: "/prompts", label: "Prompts" },
  { href: "/roteamento", label: "Roteamento" },
  { href: "/parametros", label: "Parâmetros" },
  { href: "/decisoes", label: "Decisões" },
  { href: "/imagens", label: "Imagens" },
  { href: "/observabilidade", label: "Observabilidade" },
];

const engineItems = ENGINES.map((e) => ({ id: e.id, label: e.label, isDisabled: !e.ready }));
const modelItems = MODELS.map((m) => ({ id: m.id, label: m.label }));

// `data-agent-hidden`: o agente do ui-sdk não enxerga nem mexe no header.
export function Header() {
  const pathname = usePathname();
  const { model, engine } = useSettings();
  const ref = useRef<HTMLDivElement>(null);

  // No celular o header quebra em várias linhas: --header-h acompanha a altura real
  // (o conteúdo das páginas começa abaixo dele).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () => document.documentElement.style.setProperty("--header-h", `${el.offsetHeight + 12}px`);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={ref} data-agent-hidden className="pointer-events-none fixed inset-x-0 top-0 z-40 px-3 pt-3">
      <header className="glass-strong pointer-events-auto mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl px-3 py-2">
        <Link href="/" className="flex items-center gap-2 rounded-lg pr-1 outline-brand focus-visible:outline-2">
          <span className="grid size-8 place-items-center rounded-[10px] bg-linear-to-br from-brand-500 to-brand-700 text-white shadow-xs-skeuomorphic">
            <Stars02 className="size-4" />
          </span>
          <span className="text-md font-semibold text-primary">AI Lab</span>
        </Link>

        <NavTabs
          items={NAV}
          active={NAV.find((n) => n.href !== "/" && pathname.startsWith(n.href))?.href ?? "/"}
        />

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="w-48">
            <Select
              aria-label="Engine"
              size="sm"
              items={engineItems}
              value={engine}
              onChange={(key) => key && updateSettings({ engine: String(key) })}
              disabledKeys={engineItems.filter((e) => e.isDisabled).map((e) => e.id)}
            >
              {(item) => <Select.Item id={item.id} label={item.label} isDisabled={item.isDisabled} />}
            </Select>
          </div>
          <div className="w-64">
            <Select
              aria-label="Modelo"
              size="sm"
              items={modelItems}
              value={model}
              onChange={(key) => key && updateSettings({ model: String(key) })}
            >
              {(item) => <Select.Item id={item.id} label={item.label} />}
            </Select>
          </div>
          <ThemeToggle />
        </div>
      </header>
    </div>
  );
}
