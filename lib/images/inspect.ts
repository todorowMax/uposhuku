// lib/images/inspect.ts
//
// Що за картинка перед нами, за самими байтами: формат, чи це скриншот або графіка, чи анімована і чи можна
// відправити файл як є. «Як є» означає без метаданих: у фото з телефона там геолокація, а після перекодування
// канвасом її не лишається. Чиста логіка без DOM.

export type ImageFormat = "jpeg" | "png" | "webp" | "gif" | "other";

export interface ImageInfo {
  format: ImageFormat;
  /** Стиснута без втрат (PNG, GIF, WebP VP8L): скриншот чи графіка, а не знімок. */
  graphic: boolean;
  animated: boolean;
  /** У файлі лише саме зображення й колірний профіль: ні EXIF, ні XMP, ні тексту, ні дописаного в кінець. */
  clean: boolean;
}

const ascii = (bytes: Uint8Array, start: number, length: number) => String.fromCharCode(...bytes.subarray(start, start + length));
const uint32be = (bytes: Uint8Array, at: number) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
const uint32le = (bytes: Uint8Array, at: number) => ((bytes[at + 3] << 24) | (bytes[at + 2] << 16) | (bytes[at + 1] << 8) | bytes[at]) >>> 0;

/** APP0 (JFIF) і APP14 (Adobe) потрібні для кольору; з APP2 лише ICC-профіль. Решта APPn і коментарі несуть метадані. */
const jpegSegmentAllowed = (bytes: Uint8Array, at: number): boolean => {
  const marker = bytes[at + 1];
  if (marker === 0xfe) return false;
  if (marker < 0xe0 || marker > 0xef) return true;
  if (marker === 0xe2) return ascii(bytes, at + 4, 11) === "ICC_PROFILE";
  return marker === 0xe0 || marker === 0xee;
};

/** Після SOS ідуть стиснуті дані: перший маркер кінця має бути останніми байтами, інакше щось дописано. */
const jpegEndsAtEoi = (bytes: Uint8Array, from: number): boolean => {
  for (let at = from; at < bytes.length - 1; at++) if (bytes[at] === 0xff && bytes[at + 1] === 0xd9) return at === bytes.length - 2;
  return false;
};

const jpegClean = (bytes: Uint8Array): boolean => {
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    if (bytes[at + 1] === 0xda) return jpegEndsAtEoi(bytes, at + 2);
    if (!jpegSegmentAllowed(bytes, at)) return false;
    at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
  }
  return false;
};

const PNG_PICTURE_CHUNKS = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "bKGD", "pHYs", "hIST", "sPLT", "cICP", "acTL", "fcTL", "fdAT"]);
const WEBP_PICTURE_CHUNKS = new Set(["VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF", "ICCP"]);

/** Назви шматків PNG по порядку і чи закінчується файл разом з IEND. */
const pngChunks = (bytes: Uint8Array): { names: string[]; whole: boolean } => {
  const names: string[] = [];
  let at = 8;
  while (at + 12 <= bytes.length) {
    const name = ascii(bytes, at + 4, 4);
    names.push(name);
    at += 12 + uint32be(bytes, at);
    if (name === "IEND") return { names, whole: at === bytes.length };
  }
  return { names, whole: false };
};

const webpChunks = (bytes: Uint8Array): { names: string[]; whole: boolean } => {
  const names: string[] = [];
  let at = 12;
  while (at + 8 <= bytes.length) {
    names.push(ascii(bytes, at, 4));
    const size = uint32le(bytes, at + 4);
    at += 8 + size + (size % 2);
  }
  return { names, whole: at === bytes.length && uint32le(bytes, 4) + 8 === bytes.length };
};

const inspectPng = (bytes: Uint8Array): ImageInfo => {
  const { names, whole } = pngChunks(bytes);
  return { format: "png", graphic: true, animated: names.includes("acTL"), clean: whole && names.every((name) => PNG_PICTURE_CHUNKS.has(name)) };
};

const inspectWebp = (bytes: Uint8Array): ImageInfo => {
  const { names, whole } = webpChunks(bytes);
  const animated = names.includes("ANIM");
  return { format: "webp", graphic: names.includes("VP8L"), animated, clean: whole && names.every((name) => WEBP_PICTURE_CHUNKS.has(name)) };
};

export const inspectImage = (bytes: Uint8Array): ImageInfo => {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { format: "jpeg", graphic: false, animated: false, clean: jpegClean(bytes) };
  if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === "PNG") return inspectPng(bytes);
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return inspectWebp(bytes);
  if (ascii(bytes, 0, 4) === "GIF8") return { format: "gif", graphic: true, animated: false, clean: false };
  return { format: "other", graphic: false, animated: false, clean: false };
};
