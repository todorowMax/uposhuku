// tests/helpers/image-metadata-fixtures.ts
//
// Фото з метаданими для тестів. Основа кожного це справжня картинка 4×2 пікселі, навколо неї дописано те, що кладуть
// телефони й редактори: EXIF з геолокацією, XMP, IPTC, коментарі, хвіст після кінця файла. Поруч лежить очікуваний
// чистий файл: та сама картинка й колірний профіль, а з EXIF щонайбільше орієнтація.

/** Є в кожному шматку, який має зникнути: знайшовся у виданому файлі, значить метадані витекли. */
export const SECRET = "SECRET-GPS-50.4501N-30.5234E";

const fromBase64 = (data: string) => Uint8Array.from(Buffer.from(data, "base64"));

const BASE_JPEG = fromBase64(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD074LRoLTxUgRQia3IiKBwqi3gAA9AB2ooor4jN/8AfJ/L8kdNP4Uf/9k=",
);
export const BASE_PNG = fromBase64("iVBORw0KGgoAAAANSUhEUgAAAAQAAAACCAIAAADwyuo0AAAAHElEQVR42mP4z8DA8J+BgeH/fxj5X0RE5MOHDwCJYwwESI5BagAAAABJRU5ErkJggg==");
const BASE_WEBP_LOSSLESS = fromBase64("UklGRkQAAABXRUJQVlA4TDcAAAAvA0AAAD9AEAjSLvuzbbAGQbZNYebvdoITZNtsLvd3O8HmP+gBOQJkuzYQCJCxGQFWVIjof2ADAA==");
const BASE_WEBP_LOSSY = fromBase64("UklGRjoAAABXRUJQVlA4IC4AAACwAQCdASoEAAIAAUAmJaQAAxecte0AAOJ9dG7/oef/kVZWhdoT3UaxAxkwAAAA");

export const ascii = (text: string) => Uint8Array.from(text, (char) => char.charCodeAt(0));
export const concat = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap((part) => [...part]));
export const contains = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(text);

const u16 = (value: number, little = false) => Uint8Array.from(little ? [value & 255, value >> 8] : [value >> 8, value & 255]);
const u32 = (value: number, little = false) => {
  const bytes = [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
  return Uint8Array.from(little ? bytes.reverse() : bytes);
};

/** TIFF з EXIF: орієнтація (якщо задана), опис і посилання на GPS. */
export const exifTiff = ({ orientation, little = false }: { orientation?: number; little?: boolean }) => {
  const entry = ([tag, type, count]: [number, number, number], value: Uint8Array) => concat(u16(tag, little), u16(type, little), u32(count, little), value);
  const count = orientation === undefined ? 2 : 3;
  const extra = 8 + 2 + count * 12 + 4;
  const description = ascii(`${SECRET}\0`);
  const gpsAt = extra + description.length;
  return concat(
    ascii(little ? "II" : "MM"),
    u16(42, little),
    u32(8, little),
    u16(count, little),
    entry([0x010e, 2, description.length], u32(extra, little)),
    ...(orientation === undefined ? [] : [entry([0x0112, 3, 1], concat(u16(orientation, little), u16(0)))]),
    entry([0x8825, 4, 1], u32(gpsAt, little)),
    u32(0),
    description,
    u16(1, little),
    entry([0x0001, 2, 2], ascii("N\0\0\0")),
    u32(0),
  );
};

/** Те єдине, що лишається від EXIF: TIFF з одним тегом орієнтації. */
export const orientationOnlyTiff = (orientation: number) =>
  concat(ascii("MM"), u16(42), u32(8), u16(1), u16(0x0112), u16(3), u32(1), u16(orientation), u16(0), u32(0));

const keeps = (orientation: number | undefined): orientation is number => orientation !== undefined && orientation > 1;

// ───────────── JPEG ─────────────

export const segment = (marker: number, payload: Uint8Array) => concat(Uint8Array.from([0xff, marker]), u16(payload.length + 2), payload);

/** Початок основи: SOI і APP0 (JFIF без мініатюри) разом 20 байтів, далі таблиці, кадр, скан і EOI. */
export const JPEG_HEAD = BASE_JPEG.subarray(0, 20);
export const JPEG_PICTURE = BASE_JPEG.subarray(20);

export const jpegFixture = ({ orientation, little }: { orientation?: number; little?: boolean } = {}) => {
  const jfif = JPEG_HEAD.subarray(6, 18);
  const jfifWithThumbnail = segment(0xe0, concat(jfif, Uint8Array.from([2, 1]), ascii(SECRET.slice(0, 6))));
  const icc = segment(0xe2, ascii("ICC_PROFILE\0\u0001\u0001PROFILE-BYTES"));
  const adobe = segment(0xee, ascii("Adobe\0d\0\0\0\0\u0001"));
  const dirty = concat(
    JPEG_HEAD.subarray(0, 2),
    jfifWithThumbnail,
    segment(0xe0, ascii(`JFXX\0\u0013${SECRET}`)),
    segment(0xe1, concat(ascii("Exif\0\0"), exifTiff({ orientation, little }))),
    segment(0xe1, ascii(`http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>${SECRET}</x:xmpmeta>`)),
    segment(0xe1, ascii(`http://ns.adobe.com/xmp/extension/\0${SECRET}`)),
    icc,
    segment(0xe2, ascii(`MPF\0${SECRET}`)),
    segment(0xeb, ascii(`JP${SECRET}`)),
    segment(0xed, ascii(`Photoshop 3.0\0${SECRET}`)),
    adobe,
    segment(0xfe, ascii(SECRET)),
    JPEG_PICTURE,
    // Друге зображення (MPF) чи відео «живого фото» після кінця файла.
    Uint8Array.from([0xff, 0xd8]),
    segment(0xe1, concat(ascii("Exif\0\0"), ascii(SECRET))),
    Uint8Array.from([0xff, 0xd9]),
  );
  const exif = keeps(orientation) ? segment(0xe1, concat(ascii("Exif\0\0"), orientationOnlyTiff(orientation))) : new Uint8Array(0);
  return { dirty, clean: concat(JPEG_HEAD, exif, icc, adobe, JPEG_PICTURE) };
};

// ───────────── PNG ─────────────

const crc32 = (bytes: Uint8Array) => {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
};

export const pngChunk = (name: string, data: Uint8Array) => {
  const body = concat(ascii(name), data);
  return concat(u32(data.length), body, u32(crc32(body)));
};

export const pngFixture = ({ orientation }: { orientation?: number } = {}) => {
  const head = BASE_PNG.subarray(0, 33);
  const picture = BASE_PNG.subarray(33, BASE_PNG.length - 12);
  const end = BASE_PNG.subarray(BASE_PNG.length - 12);
  const icc = pngChunk("iCCP", ascii("Display P3\0\0PROFILE-BYTES"));
  const density = pngChunk("pHYs", concat(u32(2835), u32(2835), Uint8Array.from([1])));
  const dirty = concat(
    head,
    icc,
    pngChunk("eXIf", exifTiff({ orientation })),
    density,
    pngChunk("tEXt", ascii(`Comment\0${SECRET}`)),
    pngChunk("zTXt", ascii(`Raw profile type exif\0\0${SECRET}`)),
    pngChunk("iTXt", ascii(`XML:com.adobe.xmp\0\0\0\0\0${SECRET}`)),
    pngChunk("tIME", Uint8Array.from([7, 234, 11, 30, 12, 0, 0])),
    pngChunk("prVt", ascii(SECRET)),
    picture,
    end,
    ascii(SECRET),
  );
  const exif = keeps(orientation) ? pngChunk("eXIf", orientationOnlyTiff(orientation)) : new Uint8Array(0);
  return { dirty, clean: concat(head, icc, exif, density, picture, end) };
};

// ───────────── WebP ─────────────

export const webpChunk = (name: string, data: Uint8Array) => concat(ascii(name), u32(data.length, true), data, new Uint8Array(data.length % 2));
export const webpFile = (...chunks: Uint8Array[]) => {
  const body = concat(ascii("WEBP"), ...chunks);
  return concat(ascii("RIFF"), u32(body.length, true), body);
};

const ICC_FLAG = 0x20;
const EXIF_FLAG = 0x08;
const XMP_FLAG = 0x04;
const vp8x = (flags: number) => webpChunk("VP8X", Uint8Array.from([flags, 0, 0, 0, 3, 0, 0, 1, 0, 0]));

export const webpFixture = ({ orientation, lossy = false }: { orientation?: number; lossy?: boolean } = {}) => {
  const picture = (lossy ? BASE_WEBP_LOSSY : BASE_WEBP_LOSSLESS).subarray(12);
  const icc = webpChunk("ICCP", ascii("PROFILE-BYTES"));
  const dirty = concat(
    webpFile(
      vp8x(ICC_FLAG | EXIF_FLAG | XMP_FLAG),
      icc,
      picture,
      webpChunk("EXIF", exifTiff({ orientation })),
      webpChunk("XMP ", ascii(`<x:xmpmeta>${SECRET}</x:xmpmeta>`)),
      webpChunk("JUNK", ascii(SECRET)),
    ),
    ascii(SECRET),
  );
  const clean = keeps(orientation)
    ? webpFile(vp8x(ICC_FLAG | EXIF_FLAG), icc, picture, webpChunk("EXIF", orientationOnlyTiff(orientation)))
    : webpFile(vp8x(ICC_FLAG), icc, picture);
  return { dirty, clean };
};
