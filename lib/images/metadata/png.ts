// lib/images/metadata/png.ts
//
// PNG без метаданих і без перекодування: шматки картинки, кольору й анімації копіюються разом зі своїми CRC, з eXIf
// лишається тільки орієнтація. Текст (зокрема XMP), час, невідомі шматки й усе після IEND відкидаються.

import { asciiAt, asciiBytes, concatBytes, uint32be, viewOf } from "./bytes";
import { orientationTiff, readOrientation } from "./exif-orientation";

const SIGNATURE = "\x89PNG\r\n\x1a\n";
/** Довжина, назва й CRC навколо даних шматка. */
const FRAME_BYTES = 12;
const PICTURE_CHUNKS = new Set([
  "IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "bKGD", "pHYs", "hIST", "sPLT", "cICP", "mDCV", "cLLI", "mDCv", "cLLi", "acTL", "fcTL", "fdAT",
]);

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const chunk = (name: string, data: Uint8Array) => {
  const body = concatBytes([asciiBytes(name), data]);
  return concatBytes([uint32be(data.length), body, uint32be(crc32(body))]);
};

/** Велика перша літера: шматок обов'язковий, без нього картинку не прочитати. */
const isCritical = (name: string) => name[0] >= "A" && name[0] <= "Z";

/** Що лишити від шматка: сам, перезібраний eXIf або нічого; undefined означає, що файл ми не розуміємо. */
const keptChunk = (name: string, whole: Uint8Array): Uint8Array | null | undefined => {
  if (PICTURE_CHUNKS.has(name)) return whole;
  if (name !== "eXIf") return isCritical(name) ? undefined : null;
  const tiff = orientationTiff(readOrientation(whole.subarray(8, whole.length - 4)));
  return tiff ? chunk("eXIf", tiff) : null;
};

/** Чистий PNG або null, коли структуру не розібрати (обрізаний файл, чужий обов'язковий шматок, нема IEND). */
export const stripPng = (bytes: Uint8Array): Uint8Array<ArrayBuffer> | null => {
  if (asciiAt(bytes, 0, SIGNATURE.length) !== SIGNATURE || asciiAt(bytes, 12, 4) !== "IHDR") return null;
  const view = viewOf(bytes);
  const parts: Uint8Array[] = [bytes.subarray(0, SIGNATURE.length)];
  let pixels = false;
  let at = SIGNATURE.length;
  while (at + FRAME_BYTES <= bytes.length) {
    const end = at + FRAME_BYTES + view.getUint32(at);
    if (end > bytes.length) return null;
    const name = asciiAt(bytes, at + 4, 4);
    const kept = keptChunk(name, bytes.subarray(at, end));
    if (kept === undefined) return null;
    if (kept) parts.push(kept);
    pixels ||= name === "IDAT";
    if (name === "IEND") return pixels ? concatBytes(parts) : null;
    at = end;
  }
  return null;
};
