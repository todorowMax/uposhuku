"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { onRealtime } from "@/lib/realtime/client";
import { trackPerformersReady } from "@/lib/telemetry/first-visit";
import { loadRealPerformers, usePerformerSnapshot } from "./performers";
import { createRefreshGate } from "./refresh-gate";

const POLL_MS = 30_000;

/**
 * Підтягує справжніх виконавців на карту: при відкритті, раз на пів хвилини (разом з
 * точкою «онлайн»), при поверненні на вкладку, а за подією «map» із випадковою
 * затримкою до 3 с і склейкою. Подія «presence» перечитування не викликає.
 */
export const RealPerformersSync = () => {
  const { hasResult } = usePerformerSnapshot();
  const pathname = usePathname();
  useEffect(() => {
    if (hasResult) trackPerformersReady();
  }, [hasResult, pathname]);
  useEffect(() => {
    const load = () => {
      if (!document.hidden) void loadRealPerformers();
    };
    void loadRealPerformers();
    const gate = createRefreshGate(load);
    const timer = window.setInterval(load, POLL_MS);
    const off = onRealtime((event) => {
      if (event.t === "map") gate.request();
      if (event.t === "my-placement") void import("@/lib/profile/client").then(({ loadMyProfile }) => loadMyProfile());
    });
    document.addEventListener("visibilitychange", load);
    return () => {
      window.clearInterval(timer);
      gate.cancel();
      off();
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  return null;
};
