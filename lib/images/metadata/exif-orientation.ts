// lib/images/metadata/exif-orientation.ts
//
// Єдине, що лишаємо з EXIF: орієнтація. Без неї фото з телефона показується боком. Читаємо тег зі старого блоку й
// складаємо новий TIFF, у якому більше нічого нема.

import { asciiAt, asciiBytes, concatBytes, uint16be, uint32be, viewOf } from "./bytes";

const ORIENTATION_TAG = 0x0112;
const SHORT = 3;
const LONG = 4;
const ENTRY_BYTES = 12;
/** Префікс EXIF у сегменті JPEG; деякі редактори пишуть його й у PNG та WebP. */
export const EXIF_PREFIX = "Exif\0\0";

/** Порядок байтів TIFF: true для «II», false для «MM», null коли це не TIFF. */
const littleEndian = (view: DataView): boolean | null => {
  if (view.byteLength < 8) return null;
  const mark = view.getUint16(0);
  if (mark !== 0x4949 && mark !== 0x4d4d) return null;
  const little = mark === 0x4949;
  return view.getUint16(2, little) === 42 ? little : null;
};

const entryValue = (view: DataView, at: number, little: boolean): number | null => {
  const type = view.getUint16(at + 2, little);
  if (type !== SHORT && type !== LONG) return null;
  const value = type === SHORT ? view.getUint16(at + 8, little) : view.getUint32(at + 8, little);
  return value >= 1 && value <= 8 ? value : null;
};

/** Орієнтація 1..8 з першого каталогу EXIF; null, коли тега нема або блок зіпсований. */
export const readOrientation = (exif: Uint8Array): number | null => {
  const tiff = asciiAt(exif, 0, EXIF_PREFIX.length) === EXIF_PREFIX ? exif.subarray(EXIF_PREFIX.length) : exif;
  const view = viewOf(tiff);
  const little = littleEndian(view);
  if (little === null) return null;
  const directory = view.getUint32(4, little);
  if (directory + 2 > view.byteLength) return null;
  const end = Math.min(view.byteLength, directory + 2 + view.getUint16(directory, little) * ENTRY_BYTES);
  for (let at = directory + 2; at + ENTRY_BYTES <= end; at += ENTRY_BYTES) {
    if (view.getUint16(at, little) === ORIENTATION_TAG) return entryValue(view, at, little);
  }
  return null;
};

/** Новий TIFF лише з орієнтацією, або null, коли повертати нічого (звичайна орієнтація чи без тега). */
export const orientationTiff = (orientation: number | null): Uint8Array | null => {
  if (orientation === null || orientation === 1) return null;
  // Заголовок «MM», каталог з одним записом (SHORT, одне значення) і без наступного каталогу.
  return concatBytes([asciiBytes("MM"), uint16be(42), uint32be(8), uint16be(1), uint16be(ORIENTATION_TAG), uint16be(SHORT), uint32be(1), uint16be(orientation), uint16be(0), uint32be(0)]);
};
