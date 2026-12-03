"use client";

import { useEffect, useState, type RefObject } from "react";
import type { FirstStepsTypes } from "./first-steps";

const shown = new Set<FirstStepsTypes.Role>();

const storageKey = (role: FirstStepsTypes.Role) => `findlyfy:first-steps:${role}`;

const wasShown = (role: FirstStepsTypes.Role) => {
  if (shown.has(role)) return true;
  try {
    return window.localStorage.getItem(storageKey(role)) === "1";
  } catch {
    return false;
  }
};

const markShown = (role: FirstStepsTypes.Role) => {
  shown.add(role);
  try {
    window.localStorage.setItem(storageKey(role), "1");
  } catch {
    // The in-memory record still covers remounts in this tab.
  }
};

export const useFirstSteps = (role: FirstStepsTypes.Role, skipAutomatic: RefObject<boolean>) => {
  const [opening, setOpening] = useState<"automatic" | "manual" | null>(null);

  useEffect(() => {
    if (skipAutomatic.current || wasShown(role)) return;
    const root = document.documentElement;
    let frame: number | undefined;
    const show = () => {
      if (!root.hasAttribute("data-chrome-ready") || frame !== undefined) return;
      frame = window.requestAnimationFrame(() => {
        if (wasShown(role)) return;
        markShown(role);
        setOpening("automatic");
      });
    };
    const observer = new MutationObserver(show);
    observer.observe(root, { attributes: true, attributeFilter: ["data-chrome-ready"] });
    show();
    return () => {
      observer.disconnect();
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, [role, skipAutomatic]);

  const changeOpen = (open: boolean) => {
    if (open) markShown(role);
    setOpening(open ? "manual" : null);
  };

  return { opening, changeOpen };
};
