// Справжній кодувальник, той самий, що працює в Safari. У Node модуль WASM треба передати готовим: браузер бере
// його сам за адресою поруч із кодом.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { beforeAll, describe, expect, it } from "vitest";
import decode, { init as initDecoder } from "@jsquash/webp/decode";
import { init } from "@jsquash/webp/encode";
import { inspectImage } from "@/lib/images/inspect";
import { encodeWebpWasm } from "@/lib/images/webp-wasm";
import { sniffImage } from "@/lib/server/uploads";

const require = createRequire(import.meta.url);
const compile = async (path: string) => WebAssembly.compile(await readFile(require.resolve(path)));
const initWith = (start: unknown, module: WebAssembly.Module) => (start as (module: WebAssembly.Module) => Promise<unknown>)(module);

const SIZE = 64;
/** Кольорові смужки в піксель завширшки (як дрібний текст) із напівпрозорою половиною. */
const picture = () => {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) data.set(x % 2 ? [200, 30, 30, y < SIZE / 2 ? 255 : 128] : [255, 255, 255, 255], (y * SIZE + x) * 4);
  return { data, width: SIZE, height: SIZE, colorSpace: "srgb" } as ImageData;
};

beforeAll(async () => {
  // Node 24 уміє SIMD, тож пакет бере саме цей варіант.
  await initWith(init, await compile("@jsquash/webp/codec/enc/webp_enc_simd.wasm"));
  await initWith(initDecoder, await compile("@jsquash/webp/codec/dec/webp_dec.wasm"));
  // У Node немає ImageData, а декодер створює саме її.
  globalThis.ImageData ??= function (data: Uint8ClampedArray, width: number, height: number) {
    return { data, width, height };
  } as unknown as typeof ImageData;
});

const encodeBytes = async (quality: number | "lossless") => new Uint8Array(await (await encodeWebpWasm(picture(), quality)).arrayBuffer());

describe("libwebp у WASM", () => {
  it("без втрат: WebP VP8L, пікселі й прозорість точно ті самі", async () => {
    const bytes = await encodeBytes("lossless");
    expect(sniffImage(bytes)?.mime).toBe("image/webp");
    expect(inspectImage(bytes)).toMatchObject({ graphic: true, clean: true });
    const back = await decode(bytes.buffer);
    expect(Array.from(back.data)).toEqual(Array.from(picture().data));
  });

  it("із втратами: прозорість лишається, кольорові смужки не розмиті", async () => {
    const bytes = await encodeBytes(0.85);
    expect(inspectImage(bytes)).toMatchObject({ graphic: false, clean: true });
    const back = await decode(bytes.buffer);
    const alphaAt = (y: number) => back.data[(y * SIZE + 1) * 4 + 3];
    expect(alphaAt(4)).toBe(255);
    expect(alphaAt(SIZE - 4)).toBe(128);
    // sharp_yuv: червона смужка лишається червоною, а не рожевою.
    const green = back.data[(4 * SIZE + 1) * 4 + 1];
    expect(green).toBeLessThan(90);
  });
});
