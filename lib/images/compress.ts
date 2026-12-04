// lib/images/compress.ts
//
// Один шлях стиснення фото в браузері перед відправкою: чат, чек і фото профілю. Результат WebP; перекодування
// канвасом прибирає метадані (EXIF з геолокацією), орієнтацію з EXIF застосовано вже при читанні, прозорість
// зберігається. Настройки підібрано замірами (docs/tasks/2026-11-30-photo-webp-compression.md).
"use client";

import { CHAT_PHOTO_MAX_BYTES } from "@/lib/chat/types";
import { decodeImage } from "./decode";
import { type ImageInfo, inspectImage } from "./inspect";
import { type WebpQuality, encodeWebp } from "./webp";

interface Bounds {
  maxSide: number;
  maxPixels: number;
}

type Step = Bounds & { quality: number };

/** Скриншот без втрат лишаємо в рідному розмірі: зменшена копія виходить і мутнішою, і важчою. */
const LOSSLESS_BOUNDS: Bounds = { maxSide: 8192, maxPixels: 7_500_000 };
/** Легший за це результат без втрат беремо одразу, не порівнюючи зі стисненим із втратами. */
const LOSSLESS_GOOD_BYTES = 300_000;
/** У скільки разів без втрат може бути важчим за варіант із втратами, щоб усе ще виграти. */
const LOSSLESS_PREMIUM = 1.5;

/** Знімки: спроби по порядку, перша, що влізла в ліміт. */
const PHOTO_STEPS: Step[] = [
  { maxSide: 1600, maxPixels: 2_560_000, quality: 0.88 },
  { maxSide: 1600, maxPixels: 2_560_000, quality: 0.8 },
  { maxSide: 1280, maxPixels: 1_640_000, quality: 0.78 },
  { maxSide: 1024, maxPixels: 1_050_000, quality: 0.68 },
];

/** Графіка, що не влізла без втрат: межа за площею, щоб довгий скриншот не став смужкою з нечитабельним текстом. */
const GRAPHIC_STEPS: Step[] = [
  { maxSide: 8192, maxPixels: 4_000_000, quality: 0.85 },
  { maxSide: 8192, maxPixels: 2_800_000, quality: 0.82 },
  { maxSide: 8192, maxPixels: 2_000_000, quality: 0.75 },
  { maxSide: 4096, maxPixels: 1_200_000, quality: 0.65 },
];

export const fitSize = (width: number, height: number, bounds: Bounds) => {
  const scale = Math.min(1, bounds.maxSide / Math.max(width, height), Math.sqrt(bounds.maxPixels / (width * height)));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
};

const canvasBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

type Area = { x: number; y: number; width: number; height: number };
type Size = { width: number; height: number };

/** Малює шматок картинки на нове полотно потрібного розміру; `background` потрібен лише форматам без прозорості. */
const draw = (bitmap: ImageBitmap, area: Area, size: Size & { background?: string }): HTMLCanvasElement => {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas недоступний");
  if (size.background) {
    context.fillStyle = size.background;
    context.fillRect(0, 0, size.width, size.height);
  }
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, area.x, area.y, area.width, area.height, 0, 0, size.width, size.height);
  return canvas;
};

const whole = (bitmap: ImageBitmap): Area => ({ x: 0, y: 0, width: bitmap.width, height: bitmap.height });

/** Полотно після кодування одразу звільняємо: на айфоні памʼять під полотна обмежена. */
const release = (canvas: HTMLCanvasElement) => {
  canvas.width = 0;
  canvas.height = 0;
};

const webpAt = async (bitmap: ImageBitmap, bounds: Bounds, quality: WebpQuality): Promise<Blob | null> => {
  const canvas = draw(bitmap, whole(bitmap), fitSize(bitmap.width, bitmap.height, bounds));
  try {
    return await encodeWebp(canvas, quality);
  } finally {
    release(canvas);
  }
};

const firstWebpThatFits = async (bitmap: ImageBitmap, steps: Step[], maxBytes: number): Promise<Blob | null> => {
  for (const step of steps) {
    const blob = await webpAt(bitmap, step, step.quality);
    if (!blob) return null;
    if (blob.size <= maxBytes) return blob;
  }
  return null;
};

const webpGraphic = async (bitmap: ImageBitmap, maxBytes: number): Promise<Blob | null> => {
  const exact = await webpAt(bitmap, LOSSLESS_BOUNDS, "lossless");
  if (exact && exact.size <= LOSSLESS_GOOD_BYTES) return exact;
  const lossy = await firstWebpThatFits(bitmap, GRAPHIC_STEPS, maxBytes);
  if (exact && exact.size <= maxBytes && (!lossy || exact.size <= lossy.size * LOSSLESS_PREMIUM)) return exact;
  return lossy;
};

/** Запас, коли WebP зробити не вдалося: графіка в PNG (з прозорістю), інакше JPEG на білому тлі. */
const withoutWebp = async (bitmap: ImageBitmap, graphic: boolean, maxBytes: number): Promise<Blob | null> => {
  if (graphic) {
    const canvas = draw(bitmap, whole(bitmap), fitSize(bitmap.width, bitmap.height, LOSSLESS_BOUNDS));
    const png = await canvasBlob(canvas, "image/png");
    release(canvas);
    if (png && png.size <= maxBytes) return png;
  }
  for (const step of graphic ? GRAPHIC_STEPS : PHOTO_STEPS) {
    const canvas = draw(bitmap, whole(bitmap), { ...fitSize(bitmap.width, bitmap.height, step), background: "#ffffff" });
    const jpeg = await canvasBlob(canvas, "image/jpeg", step.quality);
    release(canvas);
    if (jpeg && jpeg.size <= maxBytes) return jpeg;
  }
  return null;
};

/** Сам файл, якщо його можна відправити без перекодування: формат, який приймає сервер, без метаданих і в межах ліміту. */
const sendableAsIs = (file: File, info: ImageInfo, maxBytes: number): Blob | null => {
  if (!info.clean || info.format === "gif" || info.format === "other" || file.size > maxBytes) return null;
  return file.slice(0, file.size, `image/${info.format}`);
};

/**
 * Фото для чату й чека: якнайменше без видимої втрати якості, не більше `CHAT_PHOTO_MAX_BYTES`.
 * Анімацію канвас не зберігає, тому анімований WebP чи PNG, що влазить у ліміт, іде як є; інакше лишається перший кадр.
 */
export const compressForChat = async (file: File, maxBytes = CHAT_PHOTO_MAX_BYTES): Promise<Blob> => {
  const info = inspectImage(new Uint8Array(await file.arrayBuffer()));
  const original = sendableAsIs(file, info, maxBytes);
  if (original && info.animated) return original;
  const bitmap = await decodeImage(file);
  try {
    const result = (await (info.graphic ? webpGraphic(bitmap, maxBytes) : firstWebpThatFits(bitmap, PHOTO_STEPS, maxBytes))) ?? (await withoutWebp(bitmap, info.graphic, maxBytes));
    const bounds = info.graphic ? LOSSLESS_BOUNDS : PHOTO_STEPS[0];
    const originalFits = fitSize(bitmap.width, bitmap.height, bounds).width === bitmap.width;
    if (original && originalFits && (!result || original.size <= result.size)) return original;
    if (!result) throw new Error(`Не вдалося стиснути фото до ${Math.round(maxBytes / 1000)} КБ. Спробуйте інше.`);
    return result;
  } finally {
    bitmap.close();
  }
};

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("не вдалося стиснути"));
    reader.readAsDataURL(blob);
  });

/** Картинка роботи: той самий шлях, що для чату (WebP, скриншоти без втрат, якщо влазять), але в ліміт сервера для фото. */
export const compressWorkImageDataUrl = async (file: File, maxBytes = 300_000): Promise<string> => toDataUrl(await compressForChat(file, maxBytes));

/**
 * Фото профілю: кадр по центру в квадрат, бо аватар скрізь круглий. Повертаємо data URL: ~20 КБ спокійно їдуть
 * у JSON разом із профілем. Дрібні картинки не збільшуємо.
 */
export const compressSquareDataUrl = async (file: File, side = 320, quality = 0.85): Promise<string> => {
  const bitmap = await decodeImage(file);
  try {
    const crop = Math.min(bitmap.width, bitmap.height);
    const area: Area = { x: Math.round((bitmap.width - crop) / 2), y: Math.round((bitmap.height - crop) / 2), width: crop, height: crop };
    const size = { width: Math.min(side, crop), height: Math.min(side, crop) };
    const webp = await encodeWebp(draw(bitmap, area, size), quality);
    const blob = webp ?? (await canvasBlob(draw(bitmap, area, { ...size, background: "#ffffff" }), "image/jpeg", quality));
    if (!blob) throw new Error("не вдалося стиснути");
    return await toDataUrl(blob);
  } finally {
    bitmap.close();
  }
};
