"use client";

import { useLayoutEffect } from "react";
import { useMapNotices } from "@/lib/ui/use-map-notices";

/** Поле й навігація доступні після гідратації, незалежно від мережі та WebGL. */
export const ChromeReveal = () => {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.chromeReady = "true";
    return () => { delete root.dataset.chromeReady; };
  }, []);
  useMapNotices();
  return null;
};
