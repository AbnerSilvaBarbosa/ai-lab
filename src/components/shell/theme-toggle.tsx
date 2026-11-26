"use client";

import { Moon01, Sun } from "@untitledui/icons";
import { Button } from "@/components/base/buttons/button";
import { Tooltip } from "@/components/base/tooltip/tooltip";

// Untitled UI: o modo escuro é a classe .dark-mode no <html> (ver script no layout).
export function ThemeToggle() {
  function toggle() {
    const dark = !document.documentElement.classList.contains("dark-mode");
    const apply = () => {
      document.documentElement.classList.toggle("dark-mode", dark);
      // data-theme: lido pelo ThinkingOrb (theme="auto") para escolher a tinta do orb.
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    };
    // apple-design: evitar salto brusco de brilho → crossfade curto via View Transitions.
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (document.startViewTransition && !reduce) document.startViewTransition(apply);
    else apply();
    try {
      localStorage.setItem("ai-lab:theme", dark ? "dark" : "light");
    } catch {}
  }

  return (
    <Tooltip title="Alternar tema" placement="bottom">
      <Button
        color="tertiary"
        size="sm"
        aria-label="Alternar tema"
        onPress={toggle}
        iconLeading={
          <>
            <Moon01 data-icon className="dark:hidden" />
            <Sun data-icon className="hidden dark:block" />
          </>
        }
      />
    </Tooltip>
  );
}
