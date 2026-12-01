// lib/images/webp.ts
//
// Полотно → WebP одним кодувальником (libwebp у WASM) у всіх браузерах. Власному `canvas.toBlob` довіряти не
// можна: Safari, а з ним кожен браузер на айфоні, на запит WebP мовчки віддає PNG, а Chromium не має режиму без
// втрат (якість 1 дає VP8 із втратами). Кодувальник довантажується окремим шматком, лише з першим фото.
"use client";

import { reportError } from "@/kit/telemetry/client";

/** Якість 0…1 або «без втрат». */
export type WebpQuality = number | "lossless";

/** null: WebP тут зробити не вдалося (не завантажився кодувальник), хай викликач бере інший формат. */
export const encodeWebp = async (canvas: HTMLCanvasElement, quality: WebpQuality): Promise<Blob | null> => {
  const context = canvas.getContext("2d");
  if (!context) return null;
  try {
    const { encodeWebpWasm } = await import("./webp-wasm");
    return await encodeWebpWasm(context.getImageData(0, 0, canvas.width, canvas.height), quality);
  } catch (error) {
    reportError({ level: "warn", event: "webp_encoder_failed", message: error instanceof Error ? error.message : String(error) });
    return null;
  }
};
