import { describe, expect, it } from "vitest";
import { inspectImage } from "@/lib/images/inspect";

const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((part) => (typeof part === "string" ? [...part].map((char) => char.charCodeAt(0)) : part)));

const segment = (marker: number, body: string) => [0xff, marker, 0, body.length + 2, ...bytes(body)];
const SCAN = [0xff, 0xda, 0, 2, 0x11, 0x22, 0xff, 0xd9];
const jpeg = (...segments: number[][]) => bytes([0xff, 0xd8], ...segments, SCAN);

const chunk = (name: string, size = 0) => [0, 0, 0, size, ...bytes(name), ...new Array<number>(size + 4).fill(0)];
const png = (...chunks: number[][]) => bytes([0x89], "PNG\r\n", [0x1a, 0x0a], chunk("IHDR", 13), ...chunks, chunk("IDAT", 2), chunk("IEND"));

const riff = (name: string, size: number) => [...bytes(name), size, 0, 0, 0, ...new Array<number>(size + (size % 2)).fill(0)];
const webp = (...chunks: number[][]) => {
  const body = chunks.flat();
  return bytes("RIFF", [body.length + 4, 0, 0, 0], "WEBP", body);
};

describe("JPEG", () => {
  it("чистий: JFIF, колірний профіль і саме зображення", () => {
    expect(inspectImage(jpeg(segment(0xe0, "JFIF\0"), segment(0xe2, "ICC_PROFILE\0x"), segment(0xdb, "q")))).toEqual({ format: "jpeg", graphic: false, animated: false, clean: true });
  });

  it.each([
    ["EXIF з геолокацією", segment(0xe1, "Exif\0\0GPS")],
    ["XMP", segment(0xe1, "http://ns.adobe.com/xap/1.0/")],
    ["IPTC", segment(0xed, "Photoshop 3.0")],
    ["другий знімок MPF", segment(0xe2, "MPF\0data")],
    ["коментар", segment(0xfe, "note")],
  ])("не чистий: %s", (_, extra) => {
    expect(inspectImage(jpeg(extra)).clean).toBe(false);
  });

  it("не чистий, коли після кінця зображення щось дописано (відео «живого фото»)", () => {
    expect(inspectImage(bytes([...jpeg()], "ftypmp42 video", [0xff, 0xd9])).clean).toBe(false);
  });
});

describe("PNG", () => {
  it("це графіка; чистий без текстів і EXIF", () => {
    expect(inspectImage(png(chunk("sRGB", 1)))).toEqual({ format: "png", graphic: true, animated: false, clean: true });
    for (const name of ["tEXt", "iTXt", "zTXt", "eXIf", "tIME"]) expect(inspectImage(png(chunk(name, 4))).clean).toBe(false);
  });

  it("APNG анімований", () => {
    expect(inspectImage(png(chunk("acTL", 8))).animated).toBe(true);
  });

  it("дописане після IEND не проходить", () => {
    expect(inspectImage(bytes([...png()], "tail")).clean).toBe(false);
  });
});

describe("WebP і решта", () => {
  it("без втрат це графіка, із втратами знімок", () => {
    expect(inspectImage(webp(riff("VP8L", 5)))).toEqual({ format: "webp", graphic: true, animated: false, clean: true });
    expect(inspectImage(webp(riff("VP8 ", 6)))).toEqual({ format: "webp", graphic: false, animated: false, clean: true });
  });

  it("EXIF і XMP роблять файл не чистим, ANIM анімованим", () => {
    expect(inspectImage(webp(riff("VP8X", 10), riff("VP8 ", 6), riff("EXIF", 4))).clean).toBe(false);
    expect(inspectImage(webp(riff("VP8X", 10), riff("VP8 ", 6), riff("XMP ", 4))).clean).toBe(false);
    expect(inspectImage(webp(riff("VP8X", 10), riff("ANIM", 6), riff("ANMF", 16))).animated).toBe(true);
  });

  it("GIF і невідоме ніколи не йдуть як є", () => {
    expect(inspectImage(bytes("GIF89a"))).toMatchObject({ format: "gif", graphic: true, clean: false });
    expect(inspectImage(bytes([0, 0, 0, 24], "ftypheic"))).toMatchObject({ format: "other", graphic: false, clean: false });
  });
});
