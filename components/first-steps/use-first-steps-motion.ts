"use client";

import { useLayoutEffect, useRef } from "react";
import { gsap } from "gsap";
import { prefersReducedMotion } from "@/lib/ui/media";
import { DURATION_MS, EASE_GSAP } from "@/lib/ui/motion-tokens";

const seconds = (ms: number) => ms / 1000;

const getOrigin = (anchor: HTMLElement, panel: HTMLElement) => {
  const from = anchor.getBoundingClientRect();
  const to = panel.getBoundingClientRect();
  return {
    x: from.left - to.left,
    y: from.top - to.top,
    scaleX: from.width / Math.max(1, to.width),
    scaleY: from.height / Math.max(1, to.height),
    transformOrigin: "top left",
  };
};

const onPhone = () => window.matchMedia("(max-width: 767px)").matches;

export const useFirstStepsMotion = (open: boolean) => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const timeline = useRef<gsap.core.Timeline | null>(null);
  const closing = useRef(false);

  // Popper resolves its coordinates after the portal mounts.
  useLayoutEffect(() => {
    closing.current = false;
    if (!open || onPhone()) return;
    const frame = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      const anchor = triggerRef.current?.firstElementChild;
      if (!panel || !(anchor instanceof HTMLElement) || closing.current) return;
      const reduced = prefersReducedMotion();
      const entry = gsap.timeline().fromTo(
        panel,
        reduced ? { opacity: 0 } : { ...getOrigin(anchor, panel), opacity: 0.6 },
        {
          x: 0, y: 0, scale: 1, opacity: 1, clearProps: "transform,transformOrigin,opacity",
          duration: seconds(reduced ? DURATION_MS.base : DURATION_MS.morph),
          ease: reduced ? EASE_GSAP.reveal : EASE_GSAP.morph,
        },
      );
      if (!reduced && innerRef.current) {
        entry.fromTo(innerRef.current, { opacity: 0 }, {
          opacity: 1, duration: seconds(DURATION_MS.base), clearProps: "opacity", ease: EASE_GSAP.reveal,
        }, seconds(DURATION_MS.fast));
      }
      timeline.current = entry;
    });
    return () => {
      window.cancelAnimationFrame(frame);
      timeline.current?.kill();
    };
  }, [open]);

  const close = (done: () => void) => {
    if (closing.current) return;
    const panel = panelRef.current;
    const anchor = triggerRef.current?.firstElementChild;
    if (!panel || !(anchor instanceof HTMLElement) || onPhone()) {
      done();
      return;
    }

    closing.current = true;
    timeline.current?.kill();
    const reduced = prefersReducedMotion();
    gsap.set(panel, { clearProps: "transform,transformOrigin" });
    const exit = gsap.timeline({ onComplete: done });
    if (innerRef.current && !reduced) {
      exit.to(innerRef.current, { opacity: 0, duration: seconds(DURATION_MS.instant), ease: EASE_GSAP.exit }, 0);
    }
    exit.to(panel, {
      ...(reduced ? {} : getOrigin(anchor, panel)),
      opacity: 0,
      duration: seconds(reduced ? DURATION_MS.exit : DURATION_MS.morphBack),
      ease: reduced ? EASE_GSAP.exit : EASE_GSAP.move,
    }, 0);
    timeline.current = exit;
  };

  return { triggerRef, panelRef, innerRef, close };
};
