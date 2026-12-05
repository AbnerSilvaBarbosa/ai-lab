"use client";

import { ChevronLeftDouble, ChevronRightDouble, Menu02, Stars02, XClose } from "@untitledui/icons";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Select } from "@/components/base/select/select";
import { ENGINES } from "@/core/engines-catalog";
import { MODELS } from "@/core/models";
import { updateSettings, useSettings } from "@/lib/settings-store";
import { cx } from "@/utils/cx";
import { activeHref, NAV_AREAS } from "./nav";
import { ThemeToggle } from "./theme-toggle";

/*
 * Navegação do lab: sidebar à esquerda no desktop (recolhível para só ícones) e menu em gaveta no celular.
 * O estado recolhido mora no <html data-sidebar="collapsed">, aplicado antes da pintura pelo script do
 * layout: o CSS (variante in-data-[sidebar=collapsed]) esconde os rótulos sem piscar no carregamento.
 * `data-agent-hidden`: o agente do ui-sdk não enxerga nem mexe na navegação.
 */

const engineItems = ENGINES.map((e) => ({ id: e.id, label: e.label, isDisabled: !e.ready }));
const modelItems = MODELS.map((m) => ({ id: m.id, label: m.label }));

/** Some quando a sidebar está recolhida (só no desktop; a gaveta do celular sempre mostra tudo). */
const whenOpen = "lg:in-data-[sidebar=collapsed]:hidden";

function toggleCollapsed() {
  const html = document.documentElement;
  const collapsed = html.dataset.sidebar !== "collapsed";
  if (collapsed) html.dataset.sidebar = "collapsed";
  else delete html.dataset.sidebar;
  try {
    localStorage.setItem("ai-lab:sidebar", collapsed ? "collapsed" : "open");
  } catch {}
}

function Logo() {
  return (
    <Link href="/" className="flex min-w-0 items-center gap-2 rounded-lg outline-brand focus-visible:outline-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-linear-to-br from-brand-500 to-brand-700 text-white shadow-xs-skeuomorphic">
        <Stars02 className="size-4" />
      </span>
      <span className={cx("truncate text-md font-semibold text-primary", whenOpen)}>AI Lab</span>
    </Link>
  );
}

function NavList({ active, onNavigate }: { active?: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Telas do lab" className="flex flex-col gap-4">
      {NAV_AREAS.map((area) => (
        <div key={area.id} className="flex flex-col gap-0.5">
          {area.label && (
            <>
              <p className={cx("px-2.5 pb-1 text-xs font-semibold tracking-wide text-quaternary uppercase", whenOpen)}>{area.label}</p>
              <hr className="mx-2 mb-1 hidden border-secondary lg:in-data-[sidebar=collapsed]:block" />
            </>
          )}
          {area.items.map((item) => {
            const isActive = item.href === active;
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.desc}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                className={cx(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-semibold outline-brand transition-colors duration-150 focus-visible:outline-2",
                  "lg:in-data-[sidebar=collapsed]:justify-center lg:in-data-[sidebar=collapsed]:px-0",
                  isActive ? "bg-primary text-primary shadow-xs ring-1 ring-secondary" : "text-tertiary hover:bg-primary_hover hover:text-secondary",
                )}
              >
                <item.icon className={cx("size-5 shrink-0", isActive ? "text-brand-secondary" : "text-quaternary")} aria-hidden />
                <span className={cx("truncate", whenOpen)}>{item.label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function ChatSettings() {
  const { model, engine } = useSettings();
  return (
    <div className={cx("flex flex-col gap-2", whenOpen)}>
      <p className="px-0.5 text-xs font-semibold tracking-wide text-quaternary uppercase">Engine e modelo do chat</p>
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
      <Select aria-label="Modelo" size="sm" items={modelItems} value={model} onChange={(key) => key && updateSettings({ model: String(key) })}>
        {(item) => <Select.Item id={item.id} label={item.label} />}
      </Select>
    </div>
  );
}

export function Sidebar() {
  const pathname = usePathname();
  const active = activeHref(pathname);
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);

  // Gaveta do celular: fecha ao trocar de tela (também no voltar do navegador) e com Esc.
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div data-agent-hidden>
      {/* Desktop */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-(--sidebar-w) p-3 pr-0 transition-[width] duration-200 ease-(--ease-out) lg:block">
        <div className="glass-strong flex h-full flex-col rounded-2xl">
          <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-2 lg:in-data-[sidebar=collapsed]:justify-center">
            <Logo />
            <button
              onClick={toggleCollapsed}
              aria-label="Recolher a barra lateral"
              title="Recolher"
              className={cx("rounded-lg p-1.5 text-quaternary outline-brand hover:bg-primary_hover hover:text-secondary focus-visible:outline-2", whenOpen)}
            >
              <ChevronLeftDouble className="size-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2 [scrollbar-width:thin]">
            <NavList active={active} />
          </div>
          {/* Em dev, o selo do Next fica no canto de baixo à esquerda: o rodapé reserva o espaço dele. */}
          <div className={cx("flex flex-col gap-3 border-t border-secondary p-3", process.env.NODE_ENV === "development" && "pb-14")}>
            <ChatSettings />
            <div className="flex items-center justify-between lg:in-data-[sidebar=collapsed]:flex-col lg:in-data-[sidebar=collapsed]:gap-1">
              <ThemeToggle />
              <button
                onClick={toggleCollapsed}
                aria-label="Expandir a barra lateral"
                title="Expandir"
                className="hidden rounded-lg p-1.5 text-quaternary outline-brand hover:bg-primary_hover hover:text-secondary focus-visible:outline-2 lg:in-data-[sidebar=collapsed]:block"
              >
                <ChevronRightDouble className="size-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Celular: barra no topo + gaveta */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40 px-3 pt-3 lg:hidden">
        <header className="glass-strong pointer-events-auto flex h-14 items-center justify-between gap-2 rounded-2xl px-3">
          <Logo />
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <button
              onClick={() => setOpen(true)}
              aria-label="Abrir o menu"
              aria-expanded={open}
              className="rounded-lg p-2 text-secondary outline-brand hover:bg-primary_hover focus-visible:outline-2"
            >
              <Menu02 className="size-5" />
            </button>
          </div>
        </header>
      </div>
      <div
        aria-hidden={!open}
        onClick={() => setOpen(false)}
        className={cx("fixed inset-0 z-50 bg-black/30 transition-opacity duration-200 lg:hidden", open ? "opacity-100" : "pointer-events-none opacity-0")}
      />
      <aside
        aria-label="Menu"
        inert={!open}
        className={cx(
          "fixed inset-y-0 left-0 z-50 w-[min(19rem,85vw)] p-3 transition-transform duration-200 ease-(--ease-out) lg:hidden",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="glass-strong flex h-full flex-col rounded-2xl">
          <div className="flex items-center justify-between px-3 pt-3 pb-2">
            <Logo />
            <button onClick={() => setOpen(false)} aria-label="Fechar o menu" className="rounded-lg p-1.5 text-quaternary outline-brand hover:bg-primary_hover focus-visible:outline-2">
              <XClose className="size-5" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
            <NavList active={active} onNavigate={() => setOpen(false)} />
          </div>
          <div className="border-t border-secondary p-3">
            <ChatSettings />
          </div>
        </div>
      </aside>
    </div>
  );
}
