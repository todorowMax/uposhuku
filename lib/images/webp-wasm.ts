// lib/images/webp-wasm.ts
//
// libwebp у WASM (пакет @jsquash/webp, кодек із Squoosh). Імпортується лише динамічно з webp.ts.
"use client";

import encode, { init } from "@jsquash/webp/encode";
import type { WebpQuality } from "./webp";

/** Пакет запамʼятовує й невдале завантаження: після помилки ініціалізуємо наново. */
let failed = false;

export const encodeWebpWasm = async (pixels: ImageData, quality: WebpQuality): Promise<Blob> => {
  try {
    if (failed) await init();
    // sharp_yuv тримає чіткими кольорові літери й тонкі лінії, які звичайне проріджування кольору розмиває.
    // Для режиму без втрат quality означає старання стискача, а не якість.
    const options = quality === "lossless" ? { lossless: 1, quality: 75, method: 4 } : { quality: Math.round(quality * 100), method: 4, use_sharp_yuv: 1 };
    const buffer = await encode(pixels, options);
    failed = false;
    return new Blob([buffer], { type: "image/webp" });
  } catch (error) {
    failed = true;
    throw error;
  }
};
