"use client";

// lib/map/map-unsupported.ts
//
// Стан «карту показати не можна»: нема WebGL2 або карта не змогла
// ініціалізуватися. Ставить <html data-map-unsupported> для заставки,
// повідомляє підписників і один раз пише в журнал безособову
// подію `map_unsupported` (рівень info). Не `render_error`: це не збій коду.

import { getConsent } from "@/kit/telemetry/client";
import { hasWebGL2 } from "@/lib/maplibre/webgl-support";
import { trackMapFallback } from "@/lib/telemetry/first-visit";

export type MapSupport = "pending" | "ok" | "unsupported";
export type UnsupportedReason = "no-webgl2" | "init-failed";

let support: MapSupport = "pending";
let reported = false;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

export const subscribeMapSupport = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const getMapSupport = (): MapSupport => support;

export const markMapUnsupported = (reason: UnsupportedReason): void => {
  if (support === "unsupported") return;
  support = "unsupported";
  document.documentElement.dataset.mapUnsupported = "true";
  trackMapFallback(reason === "no-webgl2" ? "webgl2" : "initialization");
  if (!reported && getConsent() !== "denied") {
    reported = true;
    void fetch("/api/map/unsupported", {
      method: "POST",
      headers: { "content-type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ reason }),
    }).catch(() => {});
  }
  emit();
};

/** Перевірка до створення карти: без WebGL2 сцена не вантажиться взагалі. */
export const probeMapSupport = (): MapSupport => {
  if (support !== "pending") return support;
  if (hasWebGL2()) {
    support = "ok";
    emit();
  } else markMapUnsupported("no-webgl2");
  return support;
};

/** Лише для тестів. */
export const resetMapSupportForTests = (): void => {
  support = "pending";
  reported = false;
  delete document.documentElement.dataset.mapUnsupported;
  emit();
};
