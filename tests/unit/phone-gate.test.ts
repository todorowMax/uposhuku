// Ворота телефона: замовник без підтвердженого номера не дивиться відгуки, не відкриває й не веде розмову, не пропонує й не
// приймає угоду (409 phone_required), коли прапорець phone_verify увімкнений для нього. Публікація запиту номера не просить.
// Виконавця й вимкнений прапорець ворота не чіпають.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as { id: string; email: string; name: string | null } | null }));
vi.mock("@/lib/server/auth", async () => ({ ...(await vi.importActual<Record<string, unknown>>("@/lib/server/auth")), getSessionUser: async () => session.user }));
vi.mock("@/lib/server/notify", () => ({ notifyLater: vi.fn(), notifyUser: vi.fn() }));
vi.mock("@/lib/server/notify-matching", () => ({ notifyMatchingPerformers: vi.fn() }));
vi.mock("@/lib/server/realtime", () => ({ pushUser: vi.fn(), pushGlobal: vi.fn(), userOfPerformer: (id: string) => (id.startsWith("me-") ? id.slice(3) : null) }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { GET as ATTACHMENT } from "@/app/api/conversations/[id]/attachments/[attachmentId]/route";
import { POST as UPLOAD } from "@/app/api/conversations/[id]/attachments/route";
import { POST as CREATE_DEAL } from "@/app/api/conversations/[id]/deals/route";
import { GET as MESSAGES, POST as SEND } from "@/app/api/conversations/[id]/messages/route";
import { GET as LIST_TALKS, POST as OPEN_TALK } from "@/app/api/conversations/route";
import { POST as PROPOSE } from "@/app/api/deals/route";
import { POST as DEAL_ACTION } from "@/app/api/deals/[id]/route";
import { GET as RESPONSES } from "@/app/api/requests/[id]/responses/route";
import { PATCH as SET_STATUS } from "@/app/api/requests/[id]/responses/[performerId]/route";
import { POST as PUBLISH } from "@/app/api/requests/route";
import { conversations, messages } from "@/db/schema";
import { getDb } from "@/lib/server/db";
import { bindPhone } from "@/lib/server/phone-repo";
import { seedDeal } from "../helpers/account-fixtures";
import { makeUser, useTestD1 } from "../helpers/d1";
import { ctxOf as paramsOf, jsonRequest, openRequest, publishProfile } from "../helpers/route-fixtures";

const ORIGIN = "https://findlyfy.test";
const as = (id: string) => (session.user = { id, email: `${id}@example.com`, name: null });
const post = (body: unknown) => new Request(`${ORIGIN}/x`, { method: "POST", body: JSON.stringify(body) });
const get = () => new Request(`${ORIGIN}/x`);
const ctxOf = (id: string) => ({ params: Promise.resolve({ id }) });
const codeOf = async (response: Response) => ((await response.json()) as { code?: string; detail?: string }).code;
const DEAL = { title: "Сайт", description: "Опис", method: "direct", stages: [{ title: "Е", amount: 500, days: 3 }] };

let ctx: Awaited<ReturnType<typeof useTestD1>>;
beforeAll(async () => {
  ctx = await useTestD1();
  for (const id of ["pg-cust", "pg-perf", "pg-ok", "pg-c2", "pg-c3"]) await makeUser(ctx.db, id);
  await publishProfile("pg-perf");
  await getDb().insert(conversations).values({ id: "pg-conv", customerUserId: "pg-cust", performerId: "me-pg-perf", performerUserId: "pg-perf", performerName: "Виконавець", createdAt: 1, updatedAt: 1 } as never);
  // Розмови замовників без номера (pg-c2) і з номером (pg-c3) з тим самим виконавцем.
  await getDb().insert(conversations).values([
    { id: "pg-conv2", customerUserId: "pg-c2", performerId: "me-pg-perf", performerUserId: "pg-perf", performerName: "Виконавець", createdAt: 1, updatedAt: 1 },
    { id: "pg-conv3", customerUserId: "pg-c3", performerId: "me-pg-perf", performerUserId: "pg-perf", performerName: "Виконавець", createdAt: 1, updatedAt: 1 },
  ] as never);
  // Умови виставив виконавець: замовник їх приймає.
  const deal = await seedDeal({ id: "pg-deal", owner: "pg-cust", performer: "pg-perf", status: "proposed", stages: ["pending"] });
  await ctx.db.prepare("update deals set data = ? where id = 'pg-deal'").bind(JSON.stringify({ ...deal, proposedBy: "performer" })).run();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(() => {
  process.env.PHONE_HASH_KEY = "gate-key";
  process.env.PHONE_VERIFY_MODE = "allowlist";
  process.env.PHONE_VERIFY_USERS = "pg-cust@example.com,pg-perf@example.com,pg-ok@example.com,pg-c2@example.com,pg-c3@example.com";
});
afterEach(() => {
  for (const name of ["PHONE_HASH_KEY", "PHONE_VERIFY_MODE", "PHONE_VERIFY_USERS"]) delete process.env[name];
});

const customerActions = () => [
  { name: "пропозиція угоди за відгуком", run: () => PROPOSE(post({ requestId: "r", responseId: "x", performer: { id: "me-pg-perf" }, stages: [] })) },
  { name: "пропозиція умов у розмові", run: () => CREATE_DEAL(post(DEAL), ctxOf("pg-conv")) },
  { name: "прийняття угоди", run: () => DEAL_ACTION(post({ action: "accept" }), ctxOf("pg-deal")) },
];

describe("ворота телефона", () => {
  it("публікація запиту проходить без номера (201), номер просять лише на відгуках, розмовах і угодах", async () => {
    as("pg-cust");
    expect((await PUBLISH(post({ text: "Потрібен сайт для кав'ярні" }))).status).toBe(201);
  });

  it("замовник без телефона: усі дії дають 409 phone_required з текстом", async () => {
    as("pg-cust");
    for (const action of customerActions()) {
      const response = await action.run();
      expect(response.status, action.name).toBe(409);
      expect(await codeOf(response.clone()), action.name).toBe("phone_required");
      expect(((await response.json()) as { detail: string }).detail).toBe("Підтвердіть телефон, щоб переглядати відгуки, листуватися з виконавцями й домовлятися про угоди.");
    }
  });

  it("з підтвердженим телефоном дії проходять далі (не phone_required); прийняття угоди дає 200", async () => {
    await bindPhone("pg-ok", "+380509998877");
    as("pg-ok");
    expect((await PUBLISH(post({ text: "Потрібен сайт для кав'ярні" }))).status).toBe(201);
    expect(await codeOf(await PROPOSE(post({ requestId: "r", responseId: "x", performer: { id: "me-pg-perf" }, stages: [] })))).not.toBe("phone_required");
    // Власник угоди: підтверджений телефон на pg-cust.
    await bindPhone("pg-cust", "+380509998866");
    as("pg-cust");
    expect(await codeOf(await CREATE_DEAL(post(DEAL), ctxOf("pg-conv")))).not.toBe("phone_required");
    const accepted = await DEAL_ACTION(post({ action: "accept" }), ctxOf("pg-deal"));
    expect(accepted.status).toBe(200);
    await ctx.db.prepare("update users set phone_hash = null, phone_mask = null, phone_verified_at = null where id = 'pg-cust'").run();
  });

  it("прапорець вимкнений: поведінка як раніше, навіть без телефона", async () => {
    delete process.env.PHONE_VERIFY_MODE;
    as("pg-cust");
    expect((await PUBLISH(post({ text: "Потрібен сайт для кав'ярні" }))).status).toBe(201);
    for (const action of customerActions()) expect(await codeOf(await action.run()), action.name).not.toBe("phone_required");
  });

  it("виконавця ворота не чіпають: він виставляє умови й приймає угоду без телефона", async () => {
    as("pg-perf");
    expect(await codeOf(await CREATE_DEAL(post(DEAL), ctxOf("pg-conv")))).not.toBe("phone_required");
    expect(await codeOf(await DEAL_ACTION(post({ as: "performer", action: "accept" }), ctxOf("pg-deal")))).not.toBe("phone_required");
  });
});

/** Дії замовника з відгуками й розмовою; `own` це розмова, де людина замовник. */
const talkActions = (own: string, request: string) => [
  { name: "список відгуків", run: () => RESPONSES(get(), paramsOf({ id: request })) },
  { name: "статус відгуку", run: () => SET_STATUS(jsonRequest("PATCH", { status: "shortlisted" }), paramsOf({ id: request, performerId: "me-pg-perf" })) },
  { name: "відкрити розмову", run: () => OPEN_TALK(jsonRequest("POST", { performerId: "me-pg-perf" })) },
  { name: "прочитати повідомлення", run: () => MESSAGES(get(), paramsOf({ id: own })) },
  { name: "надіслати повідомлення", run: () => SEND(jsonRequest("POST", { text: "Добрий день" }), paramsOf({ id: own })) },
  { name: "фото в розмову", run: () => UPLOAD(new Request(`${ORIGIN}/x`, { method: "POST", body: new Uint8Array([1, 2, 3]) }), paramsOf({ id: own })) },
  { name: "прочитати фото", run: () => ATTACHMENT(get(), paramsOf({ id: own, attachmentId: "nope" })) },
];

describe("ворота телефона: відгуки й розмови замовника", () => {
  it("без телефона кожна дія дає 409 phone_required, а список розмов ховає текст", async () => {
    const request = await openRequest("pg-c2");
    as("pg-c2");
    for (const action of talkActions("pg-conv2", request.id)) {
      const response = await action.run();
      expect(response.status, action.name).toBe(409);
      expect(await codeOf(response), action.name).toBe("phone_required");
    }
  });

  it("з телефоном дії проходять далі (не phone_required)", async () => {
    await bindPhone("pg-c3", "+380509991122");
    const request = await openRequest("pg-c3");
    as("pg-c3");
    for (const action of talkActions("pg-conv3", request.id)) expect(await codeOf(await action.run()), action.name).not.toBe("phone_required");
    expect((await RESPONSES(get(), paramsOf({ id: request.id }))).status).toBe(200);
  });

  it("виконавця в тій самій розмові не блокуємо: читає й пише без телефона", async () => {
    as("pg-perf");
    expect((await MESSAGES(get(), paramsOf({ id: "pg-conv2" }))).status).toBe(200);
    expect((await SEND(jsonRequest("POST", { text: "Добрий день" }), paramsOf({ id: "pg-conv2" }))).status).toBe(201);
    expect(await codeOf(await UPLOAD(new Request(`${ORIGIN}/x`, { method: "POST", body: new Uint8Array([1, 2, 3]) }), paramsOf({ id: "pg-conv2" })))).not.toBe("phone_required");
  });

  it("чужий запит без телефона дає 404, а не питання про номер", async () => {
    const request = await openRequest("pg-c3");
    as("pg-c2");
    expect((await SET_STATUS(jsonRequest("PATCH", { status: "shortlisted" }), paramsOf({ id: request.id, performerId: "me-pg-perf" }))).status).toBe(404);
  });

  it("прапорець вимкнений: нічого не змінюється, навіть без телефона", async () => {
    delete process.env.PHONE_VERIFY_MODE;
    const request = await openRequest("pg-c2");
    as("pg-c2");
    for (const action of talkActions("pg-conv2", request.id)) expect(await codeOf(await action.run()), action.name).not.toBe("phone_required");
  });

  it("список розмов: замовник без телефона бачить «Нове повідомлення» замість тексту, виконавець текст", async () => {
    await getDb().insert(messages).values({ id: "pg-m1", conversationId: "pg-conv2", from: "performer", text: "Мій телефон 0501112233", kind: "text", createdAt: 5 } as never);
    as("pg-c2");
    const hidden = (await (await LIST_TALKS()).json()) as { conversations: { id: string; lastMessage: { text: string } | null; lastHumanMessage: { text: string } | null }[] };
    const mine = hidden.conversations.find((item) => item.id === "pg-conv2");
    expect(mine?.lastMessage?.text).toBe("Нове повідомлення");
    expect(mine?.lastHumanMessage?.text).toBe("Нове повідомлення");
    as("pg-perf");
    const open = (await (await LIST_TALKS()).json()) as { conversations: { id: string; lastMessage: { text: string } | null }[] };
    expect(open.conversations.find((item) => item.id === "pg-conv2")?.lastMessage?.text).not.toBe("Нове повідомлення");
  });
});
