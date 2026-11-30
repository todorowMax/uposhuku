// Метадані фото у файлах запиту: виконавець не отримує EXIF з геолокацією та XMP, а картинка, колірний профіль,
// ім'я й орієнтація лишаються. Перевіряємо весь шлях: завантаження маршрутом, R2, видачу виконавцю.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as { id: string; email: string; name: string | null } | null }));
vi.mock("@/lib/server/auth", async () => ({ ...(await vi.importActual<Record<string, unknown>>("@/lib/server/auth")), getSessionUser: async () => session.user }));
vi.mock("@/lib/server/realtime", () => ({ pushGlobal: vi.fn(), pushUser: vi.fn() }));
vi.mock("@/lib/server/notify", () => ({ notifyLater: vi.fn(), notifyUser: vi.fn() }));
vi.mock("@/lib/server/notify-matching", () => ({ notifyMatchingPerformers: vi.fn() }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { eq } from "drizzle-orm";
import { GET } from "@/app/api/request-files/[id]/route";
import { POST as upload } from "@/app/api/request-files/route";
import { requestFiles } from "@/db/schema";
import type { RequestFile } from "@/lib/requests/types";
import { getDb } from "@/lib/server/db";
import { createRequest } from "@/lib/server/request-repo";
import { getBucket } from "@/lib/server/uploads";
import { makeUser, useTestD1 } from "../helpers/d1";
import { SECRET, ascii, concat, contains, jpegFixture, pngFixture, webpFixture } from "../helpers/image-metadata-fixtures";
import { ctxOf, publishProfile } from "../helpers/route-fixtures";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const as = (id: string) => {
  session.user = { id, email: `${id}@example.com`, name: null };
};
const post = (name: string, bytes: Uint8Array) =>
  upload(new Request("https://findlyfy.test/api/request-files", { method: "POST", body: bytes.slice(), headers: { "x-file-name": encodeURIComponent(name) } }));
const get = (id: number) => GET(new Request("https://findlyfy.test/api/request-files/x"), ctxOf({ id: String(id) }));
const rowOf = async (id: number) => (await getDb().select().from(requestFiles).where(eq(requestFiles.id, id)))[0];

/** Автор завантажує файл і публікує з ним запит, далі його відкриває виконавець. */
const deliver = async (name: string, bytes: Uint8Array) => {
  as("md-author");
  const response = await post(name, bytes);
  expect(response.status).toBe(201);
  const { file } = (await response.json()) as { file: RequestFile };
  await createRequest("md-author", { text: `Запит із файлом ${name}`, tags: [], files: [{ id: file.id }] });
  as("md-perf");
  const served = await get(file.id);
  expect(served.status).toBe(200);
  return { file, served, body: new Uint8Array(await served.arrayBuffer()) };
};

beforeAll(async () => {
  ctx = await useTestD1();
  for (const id of ["md-author", "md-perf"]) await makeUser(ctx.db, id);
  await publishProfile("md-perf");
});
afterAll(async () => {
  await ctx.close();
});

describe("виконавець отримує фото без метаданих", () => {
  const cases = [
    ["Кухня.jpg", "image/jpeg", jpegFixture({ orientation: 6 })],
    ["screen.jpeg", "image/jpeg", jpegFixture()],
    ["logo.png", "image/png", pngFixture({ orientation: 8 })],
    ["photo.webp", "image/webp", webpFixture({ orientation: 3, lossy: true })],
    ["graphic.webp", "image/webp", webpFixture()],
  ] as const;

  it.each(cases)("%s: без EXIF і XMP, та сама картинка, профіль, ім'я й орієнтація", async (name, type, { dirty, clean }) => {
    expect(contains(dirty, SECRET)).toBe(true);
    const { file, served, body } = await deliver(name, dirty);
    expect(contains(body, SECRET)).toBe(false);
    expect(body).toEqual(clean);
    expect(file).toMatchObject({ name, type, size: clean.length });
    expect(served.headers.get("content-length")).toBe(String(clean.length));
    const stored = await getBucket().get((await rowOf(file.id)).key ?? "");
    expect(new Uint8Array((await stored?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(clean);
  });

  it("документи й архіви віддаються байт у байт, хоч би що було всередині", async () => {
    const files = [
      ["brief.pdf", concat(ascii("%PDF-1.4\n"), jpegFixture({ orientation: 6 }).dirty)],
      ["doc.docx", concat(Uint8Array.from([0x50, 0x4b, 0x03, 0x04]), ascii(`Exif ${SECRET}`))],
      ["notes.txt", ascii(`Exif http://ns.adobe.com/xap/1.0/ ${SECRET}`)],
      ["anim.gif", ascii(`GIF89a XMP ${SECRET}`)],
    ] as const;
    for (const [name, bytes] of files) expect((await deliver(name, bytes)).body, name).toEqual(bytes);
  });

  it("зображення, структуру якого не розібрати, не приймаємо: інакше метадані пішли б як є", async () => {
    as("md-author");
    const { dirty } = jpegFixture({ orientation: 6 });
    for (const [name, bytes] of [
      ["cut.jpg", dirty.slice(0, 120)],
      ["cut.png", pngFixture().dirty.slice(0, 60)],
      ["cut.webp", webpFixture().dirty.slice(0, 40)],
    ] as const) {
      const response = await post(name, bytes);
      expect(response.status, name).toBe(400);
      expect(((await response.json()) as { detail: string }).detail).toMatch(/Не вдалося прочитати зображення/);
    }
  });
});

describe("файли, завантажені до появи чистки", () => {
  /** Кладе байти в R2 і рядок у базу в обхід `saveRequestFile`, як лежать старі завантаження. */
  const legacy = async (name: string, type: string, bytes: Uint8Array) => {
    const key = `requests/${crypto.randomUUID()}.bin`;
    await getBucket().put(key, bytes);
    const [row] = await getDb().insert(requestFiles).values({ requestId: null, name, size: bytes.length, type, key, uploaderUserId: "md-author", createdAt: Date.now() }).returning();
    await createRequest("md-author", { text: `Давній запит із файлом ${name}`, tags: [], files: [{ id: row.id }] });
    return { id: row.id, key };
  };

  it("чистяться під час видачі, а об'єкт у R2 і рядок у базі не змінюються", async () => {
    const { dirty, clean } = jpegFixture({ orientation: 6 });
    const { id, key } = await legacy("old.jpg", "image/jpeg", dirty);
    for (const who of ["md-perf", "md-author"]) {
      as(who);
      const served = await get(id);
      expect(served.headers.get("content-length")).toBe(String(clean.length));
      expect(new Uint8Array(await served.arrayBuffer())).toEqual(clean);
    }
    expect(new Uint8Array((await (await getBucket().get(key))?.arrayBuffer()) ?? new ArrayBuffer(0))).toEqual(dirty);
    expect((await rowOf(id)).size).toBe(dirty.length);
  });

  it("зіпсоване старе зображення не віддається зовсім", async () => {
    const { id } = await legacy("broken.jpg", "image/jpeg", jpegFixture().dirty.slice(0, 120));
    as("md-perf");
    expect((await get(id)).status).toBe(404);
  });
});
