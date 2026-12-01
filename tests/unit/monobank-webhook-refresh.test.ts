import { createSign, generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Поганий X-Sign не має ганяти воркер у банк по ключ на кожен запит, а справжня зміна ключа має прийматися.

const makeKey = () => {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
  return { keyBase64: Buffer.from(pem).toString("base64"), sign: (body: string) => createSign("SHA256").update(body).sign(privateKey).toString("base64") };
};

const body = JSON.stringify({ invoiceId: "inv1", status: "success", amount: 10000, modifiedDate: "2026-11-05T10:00:00Z" });
const MINUTE = 60_000;
const START = Date.parse("2026-11-30T10:00:00Z");

let current: ReturnType<typeof makeKey>;
let stranger: ReturnType<typeof makeKey>;
let fetches: number;
let bankDown: boolean;

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  current = makeKey();
  stranger = makeKey();
  fetches = 0;
  bankDown = false;
  process.env.MONOBANK_TOKEN = "plain-token";
  delete process.env.MONOBANK_SPLIT_TOKEN;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      fetches += 1;
      return bankDown ? new Response("no", { status: 500 }) : new Response(JSON.stringify({ key: current.keyBase64 }));
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete process.env.MONOBANK_TOKEN;
});

const load = async () => (await import("@/lib/monobank/webhook")).verifyWebhookSignature;

describe("ключ банку й поганий підпис", () => {
  it("багато чужих підписів поспіль: один запит ключа, далі не частіше разу на кілька хвилин", async () => {
    const verify = await load();
    for (let index = 0; index < 10; index += 1) expect(await verify(body, stranger.sign(body))).toBe(false);
    expect(fetches).toBe(1);
    vi.setSystemTime(START + 5 * MINUTE + 1);
    for (let index = 0; index < 10; index += 1) await verify(body, stranger.sign(body));
    expect(fetches).toBe(2);
  });

  it("підпис, що не розбирається, банк не чіпає зовсім", async () => {
    const verify = await load();
    expect(await verify(body, "garbage")).toBe(false);
    expect(await verify(body, "%%%")).toBe(false);
    expect(fetches).toBe(0);
  });

  it("справжня зміна ключа приймається, щойно минув проміжок", async () => {
    const verify = await load();
    expect(await verify(body, current.sign(body))).toBe(true);
    current = makeKey();
    vi.setSystemTime(START + 5 * MINUTE + 1);
    expect(await verify(body, current.sign(body))).toBe(true);
    expect(fetches).toBe(2);
  });

  it("кілька справжніх вебхуків одночасно після зміни ключа: усі проходять з одним запитом", async () => {
    const verify = await load();
    await verify(body, current.sign(body));
    current = makeKey();
    vi.setSystemTime(START + 6 * MINUTE);
    const results = await Promise.all([1, 2, 3].map(() => verify(body, current.sign(body))));
    expect(results).toEqual([true, true, true]);
    expect(fetches).toBe(2);
  });

  it("банк не віддав ключ: повторюємо не на кожен запит, але за хвилину знову", async () => {
    const verify = await load();
    bankDown = true;
    for (let index = 0; index < 5; index += 1) expect(await verify(body, current.sign(body))).toBe(false);
    expect(fetches).toBe(1);
    bankDown = false;
    vi.setSystemTime(START + MINUTE + 1);
    expect(await verify(body, current.sign(body))).toBe(true);
    expect(fetches).toBe(2);
  });

  it("невдале оновлення не стирає наявний ключ", async () => {
    const verify = await load();
    await verify(body, current.sign(body));
    bankDown = true;
    vi.setSystemTime(START + 6 * MINUTE);
    expect(await verify(body, stranger.sign(body))).toBe(false);
    expect(await verify(body, current.sign(body))).toBe(true);
    expect(fetches).toBe(2);
  });
});
