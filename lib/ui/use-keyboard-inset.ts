"use client";

// lib/ui/use-keyboard-inset.ts
//
// Клавіатура iOS не зменшує сторінку, а лягає зверху, тож fixed-панелі опиняються під нею.
// Стежимо за visualViewport: `--kb` на елементі дорівнює висоті клавіатури, `--vvh` — видимій
// висоті. Панелі підіймаються на `--kb` і обмежують висоту за `--vvh`.

import { useEffect, type RefObject } from "react";

// Елемент: ref або сам вузол (стан із callback-ref, коли вміст монтується пізніше за хук).
export const useKeyboardInset = (element: RefObject<HTMLElement | null> | HTMLElement | null, active = true, onKeyboardChange?: (open: boolean) => void) => {
  useEffect(() => {
    const viewport = window.visualViewport;
    const target = element instanceof HTMLElement ? element : (element?.current ?? null);
    if (!active || !viewport || !target) return;
    const sync = () => {
      const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      target.style.setProperty("--kb", `${Math.round(covered)}px`);
      target.style.setProperty("--vvh", `${Math.round(viewport.height)}px`);
      // Прокрутка під час фокусу зсуває viewport, але не змінює висоту клавіатури.
      onKeyboardChange?.(Math.abs(viewport.scale - 1) < 0.02 && window.innerHeight - viewport.height > 120);
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
    };
  }, [element, active, onKeyboardChange]);
};
