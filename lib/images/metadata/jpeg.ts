// lib/images/metadata/jpeg.ts
//
// JPEG без метаданих і без перекодування: стиснуті дані й таблиці копіюються як є. З APPn лишаємо JFIF (без
// мініатюри), ICC-профіль і маркер Adobe (від нього залежать кольори), з EXIF лише орієнтацію. EXIF, XMP, IPTC,
// коментарі, інші APPn і все після кінця картинки (другі кадри MPF з картою HDR чи глибини, відео «живого фото»)
// відкидаються.

import { asciiAt, asciiBytes, concatBytes, uint16be, viewOf } from "./bytes";
import { EXIF_PREFIX, orientationTiff, readOrientation } from "./exif-orientation";

const SOI = 0xd8;
const EOI = 0xd9;
const SOS = 0xda;
const APP0 = 0xe0;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP14 = 0xee;
/** Заголовок JFIF без мініатюри: маркер, довжина й 14 байтів даних. */
const JFIF_BYTES = 18;

/** Кадр, таблиці Гаффмана й квантування, скан, інтервал рестарту: усе, з чого складається сама картинка. */
const isPicture = (marker: number) => (marker >= 0xc0 && marker <= 0xcf) || (marker >= SOS && marker <= 0xdf);

/**
 * Позиція наступного маркера від `from` або -1. Екрановані 0xFF00, маркери рестарту й байти-заповнювачі це частина
 * стиснутих даних; сміття між сегментами так само пропускаємо, як і декодери.
 */
const nextMarker = (bytes: Uint8Array, from: number): number => {
  for (let at = bytes.indexOf(0xff, from); at >= 0 && at + 1 < bytes.length; at = bytes.indexOf(0xff, at + 1)) {
    const marker = bytes[at + 1];
    if (marker >= 0xc0 && marker !== 0xff && (marker < 0xd0 || marker > 0xd7)) return at;
  }
  return -1;
};

/** Сегмент із довжиною на позиції `at`, або null, коли він виходить за межі файла. */
const segmentAt = (bytes: Uint8Array, at: number): Uint8Array | null => {
  if (at + 4 > bytes.length) return null;
  const length = viewOf(bytes).getUint16(at + 2);
  return length >= 2 && at + 2 + length <= bytes.length ? bytes.subarray(at, at + 2 + length) : null;
};

const startsPayload = (segment: Uint8Array, text: string) => asciiAt(segment, 4, text.length) === text;

const jfifWithoutThumbnail = (segment: Uint8Array) => concatBytes([Uint8Array.of(0xff, APP0), uint16be(JFIF_BYTES - 2), segment.subarray(4, JFIF_BYTES - 2), Uint8Array.of(0, 0)]);

/** Що лишити від сегмента, крім EXIF: сам сегмент, обрізаний JFIF або нічого. */
const keptSegment = (segment: Uint8Array): Uint8Array | null => {
  const marker = segment[1];
  if (isPicture(marker)) return segment;
  if (marker === APP0) return startsPayload(segment, "JFIF\0") && segment.length >= JFIF_BYTES ? jfifWithoutThumbnail(segment) : null;
  if (marker === APP2) return startsPayload(segment, "ICC_PROFILE\0") ? segment : null;
  return marker === APP14 && startsPayload(segment, "Adobe") ? segment : null;
};

const orientationSegment = (orientation: number | null): Uint8Array | null => {
  const tiff = orientationTiff(orientation);
  if (!tiff) return null;
  const payload = concatBytes([asciiBytes(EXIF_PREFIX), tiff]);
  return concatBytes([Uint8Array.of(0xff, APP1), uint16be(payload.length + 2), payload]);
};

const isExif = (segment: Uint8Array) => segment[1] === APP1 && startsPayload(segment, EXIF_PREFIX);

/** Сегменти по порядку, що лишаються. Орієнтацію бере перший блок EXIF, де вона є: на його місці блок з одним тегом. */
const segmentCleaner = () => {
  let orientation: number | null = null;
  return (segment: Uint8Array): Uint8Array | null => {
    if (orientation !== null || !isExif(segment)) return keptSegment(segment);
    orientation = readOrientation(segment.subarray(4));
    return orientationSegment(orientation);
  };
};

/**
 * Сегмент на позиції `at`, стиснуті дані після нього (бувають лише за заголовком скану, копіюються до наступного
 * маркера) і позиція цього маркера. null: файл обрізаний або зіпсований.
 */
const readPart = (bytes: Uint8Array, at: number) => {
  const segment = bytes[at + 1] === SOI ? null : segmentAt(bytes, at);
  if (!segment) return null;
  const end = at + segment.length;
  const next = nextMarker(bytes, end);
  if (segment[1] !== SOS) return { segment, data: null, next };
  return next < 0 ? null : { segment, data: bytes.subarray(end, next), next };
};

/** Чистий JPEG або null, коли структуру не розібрати (обрізаний файл, нема скану чи кінця картинки). */
export const stripJpeg = (bytes: Uint8Array): Uint8Array<ArrayBuffer> | null => {
  if (bytes[0] !== 0xff || bytes[1] !== SOI) return null;
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  const clean = segmentCleaner();
  let scanned = false;
  let at = nextMarker(bytes, 2);
  while (at >= 0) {
    if (bytes[at + 1] === EOI) return scanned ? concatBytes([...parts, bytes.subarray(at, at + 2)]) : null;
    const part = readPart(bytes, at);
    if (!part) return null;
    const kept = clean(part.segment);
    if (kept) parts.push(kept);
    if (part.data) parts.push(part.data);
    scanned ||= part.data !== null;
    at = part.next;
  }
  return null;
};
