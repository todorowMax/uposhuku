import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Encoded = { width: number; height: number; quality: number | "lossless" };

const wasm = vi.hoisted(() => ({ encodeWebpWasm: vi.fn() }));
vi.mock("@/lib/images/webp-wasm", () => wasm);
vi.mock("@/kit/telemetry/client", () => ({ reportError: vi.fn() }));

import { compressForChat, compressSquareDataUrl, fitSize } from "@/lib/images/compress";

/** Вага результату залежно від налаштувань: тест задає її під свій випадок. */
let webpSize: (encoded: Encoded) => number;
let encoded: Encoded[];
let fills: string[];
let bitmapSize: { width: number; height: number };
const createBitmap = vi.fn(async () => ({ ...bitmapSize, close: vi.fn() }));

const blobOf = (type: string, size: number) => new Blob([new Uint8Array(size)], { type });

const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((part) => (typeof part === "string" ? [...part].map((char) => char.charCodeAt(0)) : part)));
const jpegSegment = (marker: number, body: string) => [0xff, marker, 0, body.length + 2, ...bytes(body)];
const jpeg = (...segments: number[][]) => bytes([0xff, 0xd8], ...segments, [0xff, 0xda, 0, 2, 0x11, 0xff, 0xd9]);
const CAMERA_JPEG = jpeg(jpegSegment(0xe1, "Exif\0\0GPS"));
const CLEAN_JPEG = jpeg(jpegSegment(0xe0, "JFIF\0"));
const pngChunk = (name: string, size = 0) => [0, 0, 0, size, ...bytes(name), ...new Array<number>(size + 4).fill(0)];
const PNG = bytes([0x89], "PNG\r\n", [0x1a, 0x0a], pngChunk("IHDR", 13), pngChunk("tEXt", 4), pngChunk("IDAT", 2), pngChunk("IEND"));
const webpChunk = (name: string, size: number) => [...bytes(name), size, 0, 0, 0, ...new Array<number>(size).fill(0)];
const webp = (...chunks: number[][]) => {
  const body = chunks.flat();
  return bytes("RIFF", [body.length + 4, 0, 0, 0], "WEBP", body);
};
const ANIMATED_WEBP = webp(webpChunk("VP8X", 10), webpChunk("ANIM", 6), webpChunk("ANMF", 16));

const file = (content: Uint8Array, name: string, type: string) => new File([content as Uint8Array<ArrayBuffer>], name, { type });
const photo = (content = CAMERA_JPEG) => file(content, "photo.jpg", "image/jpeg");
const screenshot = () => file(PNG, "shot.png", "image/png");

beforeEach(() => {
  encoded = [];
  fills = [];
  bitmapSize = { width: 4032, height: 3024 };
  webpSize = () => 100_000;
  createBitmap.mockClear();
  vi.stubGlobal("createImageBitmap", createBitmap);
  // Розмір пікселів віддаємо той, що просять: його й перевіряємо в налаштуваннях кодування.
  const context = {
    drawImage: vi.fn(),
    fillRect: () => fills.push("fill"),
    getImageData: (...[, , width, height]: number[]) => ({ width, height, data: new Uint8ClampedArray(4) }),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => context) as never);
  // Як Safari: на запит WebP канвас віддає PNG.
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback, type) => callback(blobOf(type === "image/jpeg" ? "image/jpeg" : "image/png", 200_000)));
  wasm.encodeWebpWasm.mockReset();
  wasm.encodeWebpWasm.mockImplementation(async (pixels: ImageData, quality: Encoded["quality"]) => {
    const result: Encoded = { width: pixels.width, height: pixels.height, quality };
    encoded.push(result);
    return blobOf("image/webp", webpSize(result));
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("фото для чату", () => {
  it("у Safari, який не кодує WebP сам, виходить WebP із кодувальника в WASM", async () => {
    const result = await compressForChat(photo());
    expect(result.type).toBe("image/webp");
    expect(encoded).toEqual([{ width: 1600, height: 1200, quality: 0.88 }]);
  });

  it("орієнтацію з EXIF застосовує при читанні", async () => {
    await compressForChat(photo());
    expect(createBitmap).toHaveBeenCalledWith(expect.anything(), { imageOrientation: "from-image" });
  });

  it("поки не влазить у ліміт, знижує якість і розмір; якщо не влізло зовсім, каже про це", async () => {
    webpSize = ({ width }) => (width > 1280 ? 700_000 : 500_000);
    expect((await compressForChat(photo())).size).toBe(500_000);
    expect(encoded.map(({ width, quality }) => [width, quality])).toEqual([
      [1600, 0.88],
      [1600, 0.8],
      [1280, 0.78],
    ]);
    webpSize = () => 700_000;
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => callback(blobOf("image/jpeg", 700_000)));
    await expect(compressForChat(photo())).rejects.toThrow(/600 КБ/);
  });

  it("скриншот кодує без втрат у рідному розмірі", async () => {
    bitmapSize = { width: 1170, height: 2532 };
    webpSize = () => 160_000;
    await compressForChat(screenshot());
    expect(encoded).toEqual([{ width: 1170, height: 2532, quality: "lossless" }]);
  });

  it("важкий без втрат скриншот лишає без втрат, лише коли він не набагато важчий за стиснений", async () => {
    bitmapSize = { width: 3024, height: 1964 };
    webpSize = ({ quality }) => (quality === "lossless" ? 450_000 : 350_000);
    expect((await compressForChat(screenshot())).size).toBe(450_000);
    webpSize = ({ quality }) => (quality === "lossless" ? 590_000 : 200_000);
    expect((await compressForChat(screenshot())).size).toBe(200_000);
    webpSize = ({ quality }) => (quality === "lossless" ? 900_000 : 500_000);
    expect((await compressForChat(screenshot())).size).toBe(500_000);
  });

  it("менший файл без метаданих відправляє як є, а з EXIF перекодовує, навіть якщо оригінал менший", async () => {
    bitmapSize = { width: 800, height: 600 };
    const clean = await compressForChat(photo(CLEAN_JPEG));
    expect(clean.type).toBe("image/jpeg");
    expect(clean.size).toBe(CLEAN_JPEG.length);
    expect((await compressForChat(photo(CAMERA_JPEG))).type).toBe("image/webp");
  });

  it("чистий, але завеликий у пікселях оригінал усе одно зменшує", async () => {
    expect((await compressForChat(photo(CLEAN_JPEG))).type).toBe("image/webp");
  });

  it("анімований WebP відправляє як є: канвас лишив би перший кадр", async () => {
    const result = await compressForChat(file(ANIMATED_WEBP, "a.webp", "image/webp"));
    expect(result.size).toBe(ANIMATED_WEBP.length);
    expect(createBitmap).not.toHaveBeenCalled();
  });

  it("якщо кодувальник не завантажився, графіка йде в PNG без заливки, а фото в JPEG на білому", async () => {
    wasm.encodeWebpWasm.mockRejectedValue(new Error("no wasm"));
    expect((await compressForChat(screenshot())).type).toBe("image/png");
    expect(fills).toEqual([]);
    expect((await compressForChat(photo())).type).toBe("image/jpeg");
    expect(fills).toEqual(["fill"]);
  });
});

describe("фото профілю", () => {
  it("квадрат 320 px у WebP, і в Safari теж", async () => {
    const url = await compressSquareDataUrl(photo());
    expect(url.startsWith("data:image/webp;base64,")).toBe(true);
    expect(encoded).toEqual([{ width: 320, height: 320, quality: 0.85 }]);
  });
});

describe("fitSize", () => {
  it("не збільшує, тримає довгу сторону й площу", () => {
    expect(fitSize(800, 600, { maxSide: 1600, maxPixels: 7_500_000 })).toEqual({ width: 800, height: 600 });
    expect(fitSize(3024, 4032, { maxSide: 1600, maxPixels: 7_500_000 })).toEqual({ width: 1200, height: 1600 });
    const tall = fitSize(1170, 12_000, { maxSide: 8192, maxPixels: 7_500_000 });
    expect(tall.height).toBeLessThanOrEqual(8192);
    expect(tall.width * tall.height).toBeLessThanOrEqual(7_510_000);
  });
});
