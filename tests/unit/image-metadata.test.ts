// Чистка метаданих фото без перекодування (lib/images/metadata): краї форматів. Повний шлях через маршрути й
// основні випадки: tests/unit/request-file-metadata.test.ts.

import { describe, expect, it } from "vitest";
import { readOrientation } from "@/lib/images/metadata/exif-orientation";
import { stripImageMetadata } from "@/lib/images/metadata/strip";
import {
  BASE_PNG,
  JPEG_HEAD,
  JPEG_PICTURE,
  SECRET,
  ascii,
  concat,
  contains,
  exifTiff,
  jpegFixture,
  pngChunk,
  pngFixture,
  segment,
  webpChunk,
  webpFile,
  webpFixture,
} from "../helpers/image-metadata-fixtures";

const jpeg = (bytes: Uint8Array<ArrayBuffer>) => stripImageMetadata("image/jpeg", bytes);
const png = (bytes: Uint8Array<ArrayBuffer>) => stripImageMetadata("image/png", bytes);
const webp = (bytes: Uint8Array<ArrayBuffer>) => stripImageMetadata("image/webp", bytes);

describe("орієнтація з EXIF", () => {
  it("читається в обох порядках байтів і з префіксом «Exif»; усі вісім значень", () => {
    for (let orientation = 1; orientation <= 8; orientation++) {
      for (const little of [false, true]) expect(readOrientation(exifTiff({ orientation, little }))).toBe(orientation);
    }
    expect(readOrientation(concat(ascii("Exif\0\0"), exifTiff({ orientation: 6 })))).toBe(6);
  });

  it("нема тега, чуже значення, обрізаний чи не TIFF блок дають null без помилки", () => {
    expect(readOrientation(exifTiff({}))).toBeNull();
    expect(readOrientation(exifTiff({ orientation: 9 }))).toBeNull();
    const whole = exifTiff({ orientation: 6 });
    for (let length = 0; length < 22; length++) expect(() => readOrientation(whole.slice(0, length))).not.toThrow();
    expect(readOrientation(ascii("not a tiff block"))).toBeNull();
  });

  it("звичайна орієнтація не лишає EXIF зовсім, поворот з little-endian блоку зберігається", () => {
    const plain = jpegFixture({ orientation: 1 });
    expect(jpeg(plain.dirty)).toEqual(plain.clean);
    expect(contains(plain.clean, "Exif")).toBe(false);
    const rotated = jpegFixture({ orientation: 5, little: true });
    expect(jpeg(rotated.dirty)).toEqual(rotated.clean);
  });
});

describe("JPEG", () => {
  it("повторна чистка нічого не міняє, чистий файл лишається тим самим", () => {
    const { clean } = jpegFixture({ orientation: 6 });
    expect(jpeg(clean)).toEqual(clean);
  });

  it("кілька сканів, маркери рестарту й екрановані байти лишаються, метадані між сканами зникають", () => {
    const eoi = JPEG_PICTURE.slice(-2);
    const first = JPEG_PICTURE.subarray(0, -2);
    const second = concat(segment(0xda, Uint8Array.from([1, 1, 0, 0, 63, 0])), Uint8Array.from([0x12, 0xff, 0x00, 0xff, 0xd0, 0x34, 0xff, 0xff]));
    const dirty = concat(JPEG_HEAD, first, segment(0xfe, ascii(SECRET)), second, segment(0xe1, ascii(SECRET)), eoi);
    expect(jpeg(dirty)).toEqual(concat(JPEG_HEAD, first, second, eoi));
  });

  it("обрізаний файл, брехлива довжина сегмента, файл без скану: null", () => {
    expect(jpeg(concat(JPEG_HEAD, JPEG_PICTURE.subarray(0, -2)))).toBeNull();
    expect(jpeg(concat(JPEG_HEAD, Uint8Array.from([0xff, 0xe1, 0xff, 0xff, 1, 2, 3])))).toBeNull();
    expect(jpeg(concat(JPEG_HEAD, Uint8Array.from([0xff, 0xd9])))).toBeNull();
  });
});

describe("PNG і WebP", () => {
  it("повторна чистка нічого не міняє", () => {
    const first = pngFixture({ orientation: 6 }).clean;
    expect(png(first)).toEqual(first);
    const second = webpFixture({ orientation: 6 }).clean;
    expect(webp(second)).toEqual(second);
  });

  it("PNG з чужим обов'язковим шматком, без IHDR на початку чи без пікселів: null", () => {
    const head = BASE_PNG.subarray(0, 33);
    const end = BASE_PNG.subarray(-12);
    expect(png(concat(head, pngChunk("CgBI", ascii("1234")), BASE_PNG.subarray(33)))).toBeNull();
    expect(png(concat(BASE_PNG.subarray(0, 8), pngChunk("tEXt", ascii("a\0b")), BASE_PNG.subarray(8)))).toBeNull();
    expect(png(concat(head, end))).toBeNull();
  });

  it("кадр анімації WebP втрачає сторонні вкладені шматки, пікселі лишаються", () => {
    const pixels = webpFixture().clean.subarray(-76 + 12);
    const header = new Uint8Array(16);
    const flags = webpChunk("VP8X", Uint8Array.from([0x02, 0, 0, 0, 3, 0, 0, 1, 0, 0]));
    const animation = webpChunk("ANIM", new Uint8Array(6));
    const dirty = webpFile(flags, animation, webpChunk("ANMF", concat(header, pixels, webpChunk("JUNK", ascii(SECRET)))));
    expect(webp(dirty)).toEqual(webpFile(flags, animation, webpChunk("ANMF", concat(header, pixels))));
  });

  it("WebP коротший за обіцяне, з обрізаним шматком чи без пікселів: null", () => {
    const { clean } = webpFixture();
    expect(webp(clean.slice(0, -4))).toBeNull();
    expect(webp(webpFile(webpChunk("ICCP", ascii("x"))))).toBeNull();
    expect(webp(webpFile(concat(ascii("VP8L"), Uint8Array.from([200, 0, 0, 0, 1]))))).toBeNull();
  });
});

describe("інші типи", () => {
  it("повертаються тими самими байтами", () => {
    const bytes = ascii(`GIF89a ${SECRET}`);
    for (const mime of ["image/gif", "application/pdf", "application/zip", "text/plain; charset=utf-8"]) expect(stripImageMetadata(mime, bytes)).toBe(bytes);
  });
});
