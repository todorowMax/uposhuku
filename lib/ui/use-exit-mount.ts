"use client";

// lib/ui/use-exit-mount.ts
//
// Шар, який батько рендерить умовно (`{value && <Sheet open …/>}`), зникає з розмітки раніше, ніж Radix програє вихід.
// Хук тримає останнє значення ще `EXIT_HOLD_MS` після того, як воно стало порожнім: `shown` лишається в розмітці,
// `open` уже false, і шар виходить. Далі `shown` стає null і шар знімається.

import { useEffect, useState } from "react";
import { DURATION_MS } from "@/lib/ui/motion-tokens";

/** Вихід триває `exit`; запас, щоб Radix встиг зняти вміст сам. */
export const EXIT_HOLD_MS = DURATION_MS.exit + 100;

export const useExitMount = <T,>(value: T | null | undefined | false) => {
  const [held, setHeld] = useState<T | null>(value || null);
  const active = Boolean(value);
  if (value && value !== held) setHeld(value);
  useEffect(() => {
    if (active) return;
    const timer = setTimeout(() => setHeld(null), EXIT_HOLD_MS);
    return () => clearTimeout(timer);
  }, [active]);
  return { shown: value || held, open: active };
};
