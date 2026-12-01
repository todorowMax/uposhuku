"use client";

// components/chat/inbox/use-inbox-motion.ts
//
// Рух вікна «Повідомлення» на десктопі: розкривається з кнопки, росте й стискається між розмірами. Закриття:
// компактне вікно без панелі повертається в кнопку; розгорнуте чи з панеллю угоди виходить шаром до правого краю
// разом із панеллю й із вмістом (порожнє велике вікно, що стискається, виглядало як білий прямокутник). При
// prefers-reduced-motion відкриття без руху, закриття лише гасне. На телефоні вікно на весь екран і без руху.

import { useLayoutEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { dockedPanels, isDockedNow, panelCountStore } from "@/lib/ui/chat-window";
import { prefersReducedMotion } from "@/lib/ui/media";
import { DURATION_MS, EASE_GSAP, SHIFT_PX, STAGGER_MS } from "@/lib/ui/motion-tokens";
import { exitLayer } from "@/lib/ui/transitions";

export type InboxSize = "compact" | "wide";

const isPhone = () => window.matchMedia("(max-width: 767px)").matches;
const noMotion = () => prefersReducedMotion() || isPhone();
const seconds = (ms: number) => ms / 1000;

export const useInboxMotion = (open: boolean, setOpen: (open: boolean) => void) => {
  const [size, setSize] = useState<InboxSize>("compact");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const sizeFrom = useRef<DOMRect | null>(null);

  // Панель розкривається з кнопки: розмір, форма й м'яке світіння.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const button = buttonRef.current;
    if (!open || !panel) return;
    closing.current = false;
    if (noMotion() || !button) return;
    const to = panel.getBoundingClientRect();
    const from = button.getBoundingClientRect();
    const timeline = gsap.timeline({ onComplete: () => gsap.set(panel, { clearProps: "left,top,width,height,right,bottom,borderRadius" }) });
    timeline.fromTo(
      panel,
      { right: "auto", bottom: "auto", left: from.left, top: from.top, width: from.width, height: from.height, borderRadius: 20 },
      { left: to.left, top: to.top, width: to.width, height: to.height, borderRadius: 24, duration: seconds(DURATION_MS.morph), ease: EASE_GSAP.morph },
      0,
    );
    timeline.fromTo(innerRef.current, { opacity: 0, y: SHIFT_PX.item }, { opacity: 1, y: 0, duration: seconds(DURATION_MS.base), ease: EASE_GSAP.reveal }, seconds(DURATION_MS.fast));
    return () => {
      timeline.kill();
    };
  }, [open]);

  // Компактне ↔ розгорнуте: вікно росте з поточного розміру, колонки проявляються. Поруч із панеллю угоди розмір
  // міняється одразу: панель стає на нове місце тим самим кадром, і між половинами не зʼявляється щілина.
  const toggleSize = () => {
    sizeFrom.current = isDockedNow() ? null : (panelRef.current?.getBoundingClientRect() ?? null);
    setSize((current) => (current === "wide" ? "compact" : "wide"));
  };
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const from = sizeFrom.current;
    sizeFrom.current = null;
    if (!panel || !from || noMotion()) return;
    const to = panel.getBoundingClientRect();
    const timeline = gsap.timeline({ onComplete: () => gsap.set(panel, { clearProps: "left,top,width,height,right,bottom" }) });
    timeline.fromTo(
      panel,
      { right: "auto", bottom: "auto", left: from.left, top: from.top, width: from.width, height: from.height },
      { left: to.left, top: to.top, width: to.width, height: to.height, duration: seconds(DURATION_MS.morph), ease: EASE_GSAP.morph },
      0,
    );
    timeline.fromTo(
      panel.querySelectorAll(".inbox-side, .inbox-main"),
      { opacity: 0, y: SHIFT_PX.item },
      { opacity: 1, y: 0, duration: seconds(DURATION_MS.base), stagger: seconds(STAGGER_MS), ease: EASE_GSAP.reveal },
      seconds(DURATION_MS.instant),
    );
    return () => {
      timeline.kill();
    };
  }, [size]);

  const close = () => {
    const panel = panelRef.current;
    const button = buttonRef.current;
    if (closing.current) return;
    if (!panel || isPhone()) return setOpen(false);
    closing.current = true;
    const done = () => setOpen(false);
    // Панель угоди живе всередині розмови й зникне разом із чатом: обидві половини виходять одним рухом.
    if (size === "wide" || panelCountStore.get() > 0 || prefersReducedMotion() || !button) {
      exitLayer([panel, ...dockedPanels()], "right", done);
      return;
    }
    const from = panel.getBoundingClientRect();
    const to = button.getBoundingClientRect();
    gsap
      .timeline({ onComplete: done })
      .set(panel, { right: "auto", bottom: "auto", left: from.left, top: from.top, width: from.width, height: from.height })
      .to(innerRef.current, { opacity: 0, duration: seconds(DURATION_MS.instant), ease: EASE_GSAP.exit }, 0)
      .to(panel, { left: to.left, top: to.top, width: to.width, height: to.height, borderRadius: 20, duration: seconds(DURATION_MS.morphBack), ease: EASE_GSAP.move }, 0);
  };

  return { size, toggleSize, close, buttonRef, panelRef, innerRef };
};
