"use client";

// components/composer/parts/use-coverage-morph.ts
//
// Рядок «На карті N із M» розкривається у вікно й повертається назад: GSAP Flip з шкали руху (DESIGN.md «Motion»),
// як поле «Описати задачу» в профілі (`use-contact-bar.ts`). Кнопка-кружок їде в кут вікна й стає хрестиком, назад
// їде ліворуч. Закрити: хрестик, Escape, клік поза вікном. З `prefers-reduced-motion` без переміщення, лише проявлення.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import type { Flip } from "gsap/Flip";
import { prefersReducedMotion } from "@/lib/ui/media";
import { DURATION_MS, EASE_GSAP } from "@/lib/ui/motion-tokens";

const MORPH_PROPS = "backgroundColor,borderRadius,boxShadow,color,borderColor";
const seconds = (ms: number) => ms / 1000;

export const useCoverageMorph = () => {
  const [open, setOpen] = useState(false);
  const rowRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const flipRef = useRef<typeof Flip | null>(null);
  const stateRef = useRef<Flip.FlipState | null>(null);
  /** Де кружок стояв до перемикання (екранні координати): від цього місця він і їде. */
  const toggleFromRef = useRef<DOMRect | null>(null);
  const closing = useRef(false);

  // Flip вантажимо окремо від першого завантаження, щойно рядок з'явився (MOT-6).
  useEffect(() => {
    let alive = true;
    void import("gsap/Flip").then(({ Flip: plugin }) => {
      gsap.registerPlugin(plugin);
      if (alive) flipRef.current = plugin;
    });
    return () => {
      alive = false;
    };
  }, []);

  const change = useCallback((next: boolean) => {
    const plugin = flipRef.current;
    const shell = shellRef.current;
    const toggle = toggleRef.current;
    if (plugin && shell && toggle && !prefersReducedMotion()) {
      // Кружок не в Flip: його місце не залежить від ширини плашки, що змінюється, тож він їде своїм твіном (нижче).
      stateRef.current = plugin.getState([shell], { props: MORPH_PROPS });
      toggleFromRef.current = toggle.getBoundingClientRect();
    }
    setOpen(next);
  }, []);

  useLayoutEffect(() => {
    const plugin = flipRef.current;
    const state = stateRef.current;
    const toggleFrom = toggleFromRef.current;
    stateRef.current = null;
    toggleFromRef.current = null;
    closing.current = false;
    const body = bodyRef.current;
    if (!state || !plugin) {
      // Без руху (reduced motion чи Flip ще вантажиться) вміст лише проявляється.
      if (open && body)
        gsap.fromTo(
          body,
          { opacity: 0 },
          {
            opacity: 1,
            duration: seconds(DURATION_MS.base),
            ease: EASE_GSAP.reveal,
            clearProps: "opacity",
          },
        );
      return;
    }
    // Кінцеве місце кружка міряємо до Flip: Flip повертає плашці стару ширину, і кружок у потоці зсувається.
    const row = rowRef.current;
    const toggle = toggleRef.current;
    const toggleEnd = toggle?.getBoundingClientRect();
    const rowBase = row?.getBoundingClientRect();
    // Кружок їде в кут і назад за тією ж шкалою, що й вікно: росте довше, повертається коротше.
    plugin.from(state, {
      duration: seconds(open ? DURATION_MS.morph : DURATION_MS.morphBack),
      ease: open ? EASE_GSAP.morph : EASE_GSAP.move,
      absolute: false,
      scale: false,
      props: MORPH_PROPS,
    });
    if (toggle && toggleFrom && toggleEnd && rowBase) {
      // Ставимо кружок на кінцеве місце абсолютно й тягнемо з колишнього.
      Object.assign(toggle.style, {
        position: "absolute",
        right: "auto",
        margin: "0",
        left: `${toggleEnd.left - rowBase.left}px`,
        top: `${toggleEnd.top - rowBase.top}px`,
      });
      gsap.fromTo(
        toggle,
        { x: toggleFrom.left - toggleEnd.left, y: toggleFrom.top - toggleEnd.top },
        {
          x: 0,
          y: 0,
          duration: seconds(open ? DURATION_MS.morph : DURATION_MS.morphBack),
          ease: open ? EASE_GSAP.morph : EASE_GSAP.move,
          overwrite: true,
          onComplete: () => gsap.set(toggle, { clearProps: "x,y,transform,position,left,top,right,margin" }),
        },
      );
    }
    if (open && body) {
      // Нове вікно виходить за старим: текст проявляється через 120 мс, рядки по черзі.
      gsap.fromTo(
        body.children,
        { opacity: 0, y: 6 },
        {
          opacity: 1,
          y: 0,
          duration: seconds(DURATION_MS.base),
          delay: seconds(DURATION_MS.instant),
          stagger: 0.06,
          ease: EASE_GSAP.reveal,
          clearProps: "opacity,transform",
        },
      );
    }
  }, [open]);

  const openWindow = useCallback(() => change(true), [change]);

  /** Старий вміст гасне, потім вікно схлопується в рядок. `focus`: повернути фокус на кнопку. */
  const close = useCallback(
    (focus = false) => {
      if (closing.current) return;
      closing.current = true;
      const finish = () => {
        change(false);
        if (focus) toggleRef.current?.focus();
      };
      const body = bodyRef.current;
      if (!body || prefersReducedMotion()) {
        finish();
        return;
      }
      gsap.to(body.children, {
        opacity: 0,
        duration: seconds(DURATION_MS.instant),
        ease: EASE_GSAP.exit,
        onComplete: finish,
      });
    },
    [change],
  );

  const toggle = () => (open ? close(true) : openWindow());

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const inside = event.target instanceof Node && (shellRef.current?.contains(event.target) || toggleRef.current?.contains(event.target));
      if (event.target instanceof Node && !inside) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const inside = event.target instanceof Node && (shellRef.current?.contains(event.target) || toggleRef.current?.contains(event.target));
      if (!inside && event.target !== document.body) return;
      close(true);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, close]);

  return { open, toggle, rowRef, shellRef, toggleRef, bodyRef };
};
