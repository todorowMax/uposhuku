// lib/images/metadata/webp.ts
//
// WebP без метаданих і без перекодування: шматки картинки, прозорості, анімації й ICC-профіль копіюються як є, з EXIF
// лишається тільки орієнтація. XMP, невідомі шматки (і всередині кадрів анімації) та все після кінця RIFF
// відкидаються; прапорці VP8X і довжина RIFF переписуються під те, що лишилося.

import { asciiAt, asciiBytes, concatBytes, uint32le, viewOf } from "./bytes";
import { orientationTiff, readOrientation } from "./exif-orientation";

interface Chunk {
  name: string;
  data: Uint8Array;
}

const PICTURE_CHUNKS = new Set(["VP8X", "ICCP", "ANIM", "ANMF", "ALPH", "VP8 ", "VP8L"]);
const FRAME_CHUNKS = new Set(["ALPH", "VP8 ", "VP8L"]);
const PIXEL_CHUNKS = new Set(["VP8 ", "VP8L", "ANMF"]);
const HEADER_BYTES = 8;
/** Заголовок кадру анімації перед його вкладеними шматками. */
const FRAME_HEADER_BYTES = 16;
const VP8X_BYTES = 10;
const EXIF_FLAG = 0x08;
const XMP_FLAG = 0x04;

/** Шматки підряд до кінця `bytes`, або null, коли якийсь із них обрізаний. Байт вирівнювання в кінці може бракувати. */
const readChunks = (bytes: Uint8Array): Chunk[] | null => {
  const view = viewOf(bytes);
  const chunks: Chunk[] = [];
  let at = 0;
  while (at + HEADER_BYTES <= bytes.length) {
    const size = view.getUint32(at + 4, true);
    const end = at + HEADER_BYTES + size;
    if (end > bytes.length) return null;
    chunks.push({ name: asciiAt(bytes, at, 4), data: bytes.subarray(at + HEADER_BYTES, end) });
    at = end + (size % 2);
  }
  return chunks;
};

const writeChunk = ({ name, data }: Chunk) => concatBytes([asciiBytes(name), uint32le(data.length), data, new Uint8Array(data.length % 2)]);

/** Кадр анімації без сторонніх вкладених шматків. */
const cleanFrame = (data: Uint8Array): Uint8Array | null => {
  if (data.length < FRAME_HEADER_BYTES) return null;
  const inner = readChunks(data.subarray(FRAME_HEADER_BYTES));
  if (!inner) return null;
  return concatBytes([data.subarray(0, FRAME_HEADER_BYTES), ...inner.filter(({ name }) => FRAME_CHUNKS.has(name)).map(writeChunk)]);
};

/** Прапорці VP8X мають збігатися з тим, які шматки лишилися. */
const withFlags = (data: Uint8Array, hasExif: boolean): Uint8Array | null => {
  if (data.length < VP8X_BYTES) return null;
  const copy = data.slice();
  copy[0] = (copy[0] & ~(EXIF_FLAG | XMP_FLAG)) | (hasExif ? EXIF_FLAG : 0);
  return copy;
};

/** Що лишити від шматка: дані (можливо, переписані), нічого або undefined, коли шматок зіпсований. */
const keptData = ({ name, data }: Chunk, exif: Uint8Array | null): Uint8Array | null | undefined => {
  if (name === "EXIF") return exif;
  if (!PICTURE_CHUNKS.has(name)) return null;
  if (name === "VP8X") return withFlags(data, exif !== null) ?? undefined;
  return name === "ANMF" ? (cleanFrame(data) ?? undefined) : data;
};

/** Довжина з заголовка RIFF обрізає дописане в кінець; null, коли файл коротший за обіцяне. */
const riffBody = (bytes: Uint8Array): Uint8Array | null => {
  if (bytes.length < 12 || asciiAt(bytes, 0, 4) !== "RIFF" || asciiAt(bytes, 8, 4) !== "WEBP") return null;
  const end = HEADER_BYTES + viewOf(bytes).getUint32(4, true);
  // Останній байт вирівнювання деякі кодувальники рахують, але не пишуть.
  return end <= bytes.length + 1 ? bytes.subarray(12, end) : null;
};

/** Чистий WebP або null, коли структуру не розібрати. */
export const stripWebp = (bytes: Uint8Array): Uint8Array<ArrayBuffer> | null => {
  const body = riffBody(bytes);
  const chunks = body && readChunks(body);
  if (!chunks?.some(({ name }) => PIXEL_CHUNKS.has(name))) return null;
  const source = chunks.find(({ name }) => name === "EXIF");
  const exif = source ? orientationTiff(readOrientation(source.data)) : null;
  const parts: Uint8Array[] = [];
  for (const chunk of chunks) {
    const data = keptData(chunk, exif);
    if (data === undefined) return null;
    if (data) parts.push(writeChunk({ name: chunk.name, data }));
  }
  const result = concatBytes([asciiBytes("WEBP"), ...parts]);
  return concatBytes([asciiBytes("RIFF"), uint32le(result.length), result]);
};
