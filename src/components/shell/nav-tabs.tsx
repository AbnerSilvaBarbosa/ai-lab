"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { cx } from "@/utils/cx";

type Item = { href: string; label: string };

const itemClass = "rounded-lg px-3 py-1.5 text-sm font-semibold whitespace-nowrap";

/*
 * Receita "Tab indicator" (skill animate): a lista é duplicada; a cópia tem o visual ATIVO
 * e é recortada com clip-path só em cima da aba ativa. Ao navegar, o recorte desliza:
 * fundo e texto mudam juntos, sem interpolar cores separadas.
 * Navegação é usada dezenas de vezes por sessão → rápido (250ms) e sem bounce.
 */
export function NavTabs({ items, active }: { items: Item[]; active: string }) {
  const listRef = useRef<HTMLDivElement>(null);
  const [clip, setClip] = useState<string>();
  const [animate, setAnimate] = useState(false);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const update = () => {
      const el = list.querySelector<HTMLElement>(`[data-href="${active}"]`);
      if (!el) return;
      const right = list.offsetWidth - (el.offsetLeft + el.offsetWidth);
      setClip(`inset(${el.offsetTop}px ${right}px ${list.offsetHeight - el.offsetTop - el.offsetHeight}px ${el.offsetLeft}px round 8px)`);
    };
    update();
    // Só anima depois da primeira medida (sem deslizar no carregamento da página).
    const id = requestAnimationFrame(() => setAnimate(true));
    const ro = new ResizeObserver(update);
    ro.observe(list);
    return () => {
      cancelAnimationFrame(id);
      ro.disconnect();
    };
  }, [active]);

  return (
    <nav className="relative max-w-full min-w-0 overflow-x-auto rounded-[10px] bg-secondary_alt/60 p-0.5 ring-1 ring-secondary ring-inset [scrollbar-width:none]">
      <div ref={listRef} className="relative flex gap-0.5">
        {items.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            data-href={item.href}
            aria-current={item.href === active ? "page" : undefined}
            className={cx(itemClass, "text-quaternary transition-colors duration-150 hover:text-secondary")}
          >
            {item.label}
          </Link>
        ))}

        {/* Cópia com o visual ativo, recortada na aba atual */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex gap-0.5"
          style={{
            clipPath: clip,
            transition: animate ? "clip-path 250ms var(--ease-in-out)" : undefined,
          }}
        >
          {items.map((item) => (
            <span key={item.href} className={cx(itemClass, "bg-primary_alt text-secondary shadow-xs ring-1 ring-primary ring-inset")}>
              {item.label}
            </span>
          ))}
        </div>
      </div>
    </nav>
  );
}
