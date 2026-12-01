// lib/images/metadata/strip.ts
//
// Прибирає з фото метадані (EXIF з геолокацією, XMP, IPTC, коментарі, дописане в кінець), не перекодовуючи його:
// пікселі, колірний профіль і орієнтація лишаються. Чиста логіка без DOM і Node, працює у воркері.

import { stripJpeg } from "./jpeg";
import { stripPng } from "./png";
import { stripWebp } from "./webp";

const STRIPPERS = new Map([
  ["image/jpeg", stripJpeg],
  ["image/png", stripPng],
  ["image/webp", stripWebp],
]);

/** Чи вміємо чистити цей тип; решту (документи, GIF, текст) не чіпаємо. */
export const canStripMetadata = (mime: string) => STRIPPERS.has(mime);

/**
 * Файл без метаданих. Для інших типів повертає ті самі байти. null: картинку не вдалося розібрати, тож віддавати її
 * не можна, бо метадані пішли б разом із нею.
 */
export const stripImageMetadata = (mime: string, bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> | null => {
  const strip = STRIPPERS.get(mime);
  return strip ? strip(bytes) : bytes;
};
