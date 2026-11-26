"use client";

import { useSyncExternalStore, type CSSProperties } from "react";
import { cx } from "@/utils/cx";

/*
 * Cursor da IA: mostra ONDE o agente está mexendo no painel.
 * A ponte (agent-bridge) chama `pointAt` + `click` dentro do `allow` de cada passo,
 * então o cursor chega no controle e "clica" um instante antes de o valor mudar.
 *
 * Movimento (skills animate/apple-design): elemento que já está na tela indo de A a B
 * usa ease-in-out; o tempo cresce com a distância, com teto, para não parecer lento.
 * Com "reduzir movimento", o cursor não viaja: aparece no destino com fade.
 */

type CursorState = {
  visible: boolean;
  x: number;
  y: number;
  travel: number;
  label?: string;
  /** Rótulo à esquerda do cursor quando ele está perto da borda direita do painel. */
  flip: boolean;
  clicking: boolean;
  clickId: number;
};

let state: CursorState = { visible: false, x: -80, y: -80, travel: 0, flip: false, clicking: false, clickId: 0 };
const listeners = new Set<() => void>();
function set(patch: Partial<CursorState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const get = () => state;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

let hideTimer: ReturnType<typeof setTimeout> | undefined;

/** Ponto de partida: o campo do chat, como se o agente "saísse" da conversa. */
function origin() {
  const box = document.querySelector("[data-agent-origin]")?.getBoundingClientRect();
  return box ? { x: box.left + 40, y: box.top + box.height / 2 } : { x: innerWidth - 220, y: innerHeight - 60 };
}

export const agentCursor = {
  async pointAt(el: HTMLElement, label: string) {
    clearTimeout(hideTimer);
    const r0 = el.getBoundingClientRect();
    if (r0.top < 90 || r0.bottom > innerHeight - 20) {
      el.scrollIntoView({ block: "center", behavior: reduced() ? "auto" : "smooth" });
      await sleep(reduced() ? 0 : 380);
    }
    if (!state.visible) {
      const o = origin();
      set({ x: o.x, y: o.y, travel: 0, label: undefined });
      await sleep(16);
      set({ visible: true });
      await sleep(60);
    }
    const r = el.getBoundingClientRect();
    const x = r.left + Math.min(r.width / 2, 60);
    const y = r.top + r.height * 0.6;
    const travel = reduced() ? 0 : Math.round(Math.min(620, Math.max(300, Math.hypot(x - state.x, y - state.y) * 0.75)));
    const panelRight = document.querySelector("main section")?.getBoundingClientRect().right ?? innerWidth;
    set({ x, y, travel, label, flip: x > panelRight - 240 });
    await sleep(travel + 30);
  },

  async click() {
    set({ clicking: true, clickId: state.clickId + 1 });
    await sleep(120);
    set({ clicking: false });
    await sleep(110);
  },

  /** Some depois de um respiro, para dar tempo de ver o último controle mudar. */
  hide(delay = 1100) {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => set({ visible: false }), delay);
  },
};

export function AgentCursor() {
  const s = useSyncExternalStore(subscribe, get, get);
  return (
    <div
      aria-hidden
      className="ai-cursor"
      data-clicking={s.clicking || undefined}
      style={
        {
          transform: `translate3d(${s.x}px, ${s.y}px, 0)`,
          opacity: s.visible ? 1 : 0,
          "--ai-cursor-travel": `${s.travel}ms`,
        } as CSSProperties
      }
    >
      {s.clickId > 0 && <span key={s.clickId} className="ai-cursor-ripple" />}
      <svg className="ai-cursor-arrow relative" width="26" height="26" viewBox="0 0 26 26" style={{ transformOrigin: "3px 3px" }}>
        <defs>
          <linearGradient id="ai-cursor-fill" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#9E77ED" />
            <stop offset="1" stopColor="#6941C6" />
          </linearGradient>
        </defs>
        <path
          d="M3 2.5 L22 11.2 L13.6 13.6 L10.4 22.5 Z"
          fill="url(#ai-cursor-fill)"
          stroke="white"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
      {s.label && (
        <span
          className={cx(
            "absolute top-5 flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-2 text-xs font-semibold whitespace-nowrap text-white shadow-lg shadow-brand-600/30 ring-1 ring-white/30",
            "bg-linear-to-br from-brand-500 to-brand-700",
            s.flip ? "right-4 rounded-tr-sm" : "left-5 rounded-tl-sm",
          )}
        >
          <span className="rounded-full bg-white/20 px-1.5 py-px text-[10px] tracking-wide uppercase">IA</span>
          {s.label}
        </span>
      )}
    </div>
  );
}
