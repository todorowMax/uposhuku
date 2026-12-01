// Обмеження боржника комісії: чисте правило (lib/fees/restriction.ts) і відмови 409 `fee_overdue` на маршрутах
// (lib/server/fee-gate.ts). D1 справжній (miniflare).

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const bank = vi.hoisted(() => ({ create: vi.fn() }));
const session = vi.hoisted(() => ({ user: null as { id: string; email: string; name: string | null } | null }));
vi.mock("@/lib/server/auth", async () => ({ ...(await vi.importActual<Record<string, unknown>>("@/lib/server/auth")), getSessionUser: async () => session.user }));
vi.mock("@/lib/server/notify", () => ({ notifyLater: vi.fn(), notifyUser: vi.fn() }));
vi.mock("@/lib/server/notify-matching", () => ({ notifyMatchingPerformers: vi.fn() }));
vi.mock("@/lib/server/realtime", () => ({ pushUser: vi.fn(), pushGlobal: vi.fn(), userOfPerformer: (id: string) => (id.startsWith("me-") ? id.slice(3) : null) }));
vi.mock("@/lib/monobank/client", async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), createInvoice: bank.create }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { POST as MESSAGE } from "@/app/api/conversations/[id]/messages/route";
import { POST as CREATE_TERMS } from "@/app/api/conversations/[id]/deals/route";
import { POST as OPEN_TALK } from "@/app/api/conversations/route";
import { POST as DEAL_ACTION } from "@/app/api/deals/[id]/route";
import { POST as PROPOSE } from "@/app/api/deals/route";
import { PUT as RESPOND } from "@/app/api/feed/[id]/response/route";
import { POST as PAY } from "@/app/api/fees/invoice/route";
import { GET as FEES } from "@/app/api/fees/route";
import { PATCH as PATCH_REQUEST } from "@/app/api/requests/[id]/route";
import { POST as PUBLISH } from "@/app/api/requests/route";
import { conversations, feeDisputes, feeEntries, feeInvoices } from "@/db/schema";
import type { DueEntry } from "@/lib/fees/due";
import { feeRestrictionOf } from "@/lib/fees/restriction";
import { getDb } from "@/lib/server/db";
import { FEE_BANK_DOWN_MS } from "@/lib/server/fee-bank-down";
import { saveFeatureSetting } from "@/lib/server/features";
import { closeRequest } from "@/lib/server/request-repo";
import { seedDeal } from "../helpers/account-fixtures";
import { makeUser, useTestD1 } from "../helpers/d1";
import { ctxOf, jsonRequest, openRequest, publishProfile } from "../helpers/route-fixtures";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-01T10:00:00Z");

describe("чи обмежений боржник", () => {
  /** Нарахування II кварталу: строк минув 14 липня; нарахування IV кварталу: строк у січні 2027. */
  const OLD: DueEntry = { amountKop: 5000, createdAt: Date.parse("2026-05-10T10:00:00Z"), key: "d:s1:0" };
  const FRESH: DueEntry = { amountKop: 7000, createdAt: Date.parse("2026-11-10T10:00:00Z"), key: "d:s2:0" };
  const base = { entries: [OLD, FRESH], now: NOW, enabled: true, bankReady: true, pendingKop: 0 };

  it("прострочене лише те, чий строк минув", () => {
    expect(feeRestrictionOf(base)).toEqual({ overdueKop: 5000 });
    expect(feeRestrictionOf({ ...base, entries: [FRESH] })).toBeNull();
    expect(feeRestrictionOf({ ...base, entries: [] })).toBeNull();
  });

  it("оплата гасить найстаріше: часткова лишає залишок, повна знімає обмеження", () => {
    expect(feeRestrictionOf({ ...base, entries: [OLD, FRESH, { amountKop: -2000, createdAt: NOW - DAY }] })).toEqual({ overdueKop: 3000 });
    expect(feeRestrictionOf({ ...base, entries: [OLD, FRESH, { amountKop: -5000, createdAt: NOW - DAY }] })).toBeNull();
  });

  it("не обмежуємо: прапорець вимкнений, немає чим платити, банк обробляє рахунок на прострочену суму, борг лише спірний", () => {
    expect(feeRestrictionOf({ ...base, enabled: false })).toBeNull();
    expect(feeRestrictionOf({ ...base, bankReady: false })).toBeNull();
    expect(feeRestrictionOf({ ...base, pendingKop: 5000 })).toBeNull();
    expect(feeRestrictionOf({ ...base, pendingKop: 4999 })).toEqual({ overdueKop: 5000 });
    expect(feeRestrictionOf({ ...base, entries: [{ ...OLD, disputed: true }, FRESH] })).toBeNull();
  });
});

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const PEOPLE = ["fr-debtor", "fr-clean", "fr-maker", "fr-new"];
const as = (id: string) => (session.user = { id, email: `${id}@example.com`, name: null });
const debt = (userId: string, id: string, amount = 5000) =>
  getDb().insert(feeEntries).values({ id, userId, kind: "accrual", amount, dealId: `old-${id}`, stageId: "s1", createdBy: "system", createdAt: Date.now() - 200 * DAY });
const codeOf = async (response: Response) => ((await response.clone().json()) as { code?: string }).code;
const TERMS = { title: "Сайт", description: "Опис", method: "direct", stages: [{ title: "Е", amount: 500, days: 3 }] };
const act = (dealId: string, body: Record<string, unknown>) => DEAL_ACTION(jsonRequest("POST", body), ctxOf({ id: dealId }));
const talk = (performer: string) => OPEN_TALK(jsonRequest("POST", { performerId: `me-${performer}` }));
const respond = (requestId: string) => RESPOND(jsonRequest("PUT", { price: 100, days: 3, message: "Можу зробити цю роботу за три дні, маю досвід." }), ctxOf({ id: requestId }));

/** Запропонована угода; `proposedBy` без значення означає пропозицію замовника за відгуком. */
const proposed = async ({ id, owner, performer, proposedBy }: { id: string; owner: string; performer: string; proposedBy?: "performer" }) => {
  const deal = await seedDeal({ id, owner, performer, status: "proposed", stages: ["pending"] });
  await ctx.db.prepare("update deals set data = ? where id = ?").bind(JSON.stringify({ ...deal, proposedBy }), id).run();
};

beforeAll(async () => {
  ctx = await useTestD1();
  for (const id of PEOPLE) await makeUser(ctx.db, id);
  for (const id of ["fr-debtor", "fr-maker", "fr-new"]) await publishProfile(id);
  await getDb().insert(conversations).values([
    { id: "fr-conv", customerUserId: "fr-debtor", performerId: "me-fr-maker", performerUserId: "fr-maker", createdAt: 1, updatedAt: 1 },
    // Тут боржник виконавець.
    { id: "fr-conv-perf", customerUserId: "fr-clean", performerId: "me-fr-debtor", performerUserId: "fr-debtor", createdAt: 1, updatedAt: 1 },
  ]);
  await debt("fr-debtor", "fr-old");
  await saveFeatureSetting({ name: "fee_restrict", setting: { mode: "allowlist", users: PEOPLE.map((id) => `${id}@example.com`) }, adminEmail: "admin@example.com" });
});
afterAll(async () => {
  delete process.env.MONOBANK_TOKEN;
  await ctx.close();
});
beforeEach(() => {
  process.env.MONOBANK_TOKEN = "test-token";
  session.user = null;
});

describe("відмови боржнику", () => {
  it("публікація й відновлення запиту: 409 fee_overdue з сумою; «ще актуально», правка й закриття проходять", async () => {
    as("fr-debtor");
    const refused = await PUBLISH(jsonRequest("POST", { text: "Потрібен сайт для кав'ярні" }));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: "fee_overdue", detail: "Сплатіть 50 ₴, щоб продовжити." });
    const own = await openRequest("fr-debtor");
    expect((await PATCH_REQUEST(jsonRequest("PATCH", { renew: true }), ctxOf({ id: own.id }))).status).toBe(200);
    expect((await PATCH_REQUEST(jsonRequest("PATCH", { status: "closed" }), ctxOf({ id: own.id }))).status).toBe(200);
    expect(await codeOf(await PATCH_REQUEST(jsonRequest("PATCH", { status: "open" }), ctxOf({ id: own.id })))).toBe("fee_overdue");
    await closeRequest("fr-debtor", own.id);
  });

  it("нова угода в обох ролях", async () => {
    as("fr-debtor");
    expect(await codeOf(await PROPOSE(jsonRequest("POST", { requestId: "r", responseId: "x", performer: { id: "me-fr-maker" }, stages: [] })))).toBe("fee_overdue");
    expect(await codeOf(await CREATE_TERMS(jsonRequest("POST", TERMS), ctxOf({ id: "fr-conv" })))).toBe("fee_overdue");
    expect(await codeOf(await CREATE_TERMS(jsonRequest("POST", TERMS), ctxOf({ id: "fr-conv-perf" })))).toBe("fee_overdue");
    // Друга сторона без боргу умови виставляє.
    as("fr-clean");
    expect((await CREATE_TERMS(jsonRequest("POST", TERMS), ctxOf({ id: "fr-conv-perf" }))).status).toBe(201);
  });

  it("прийняття угоди боржником у обох ролях; відхилити можна", async () => {
    await proposed({ id: "fr-d1", owner: "fr-debtor", performer: "fr-maker", proposedBy: "performer" });
    await proposed({ id: "fr-d2", owner: "fr-clean", performer: "fr-debtor" });
    as("fr-debtor");
    expect(await codeOf(await act("fr-d1", { action: "accept" }))).toBe("fee_overdue");
    expect(await codeOf(await act("fr-d2", { as: "performer", action: "accept" }))).toBe("fee_overdue");
    expect((await act("fr-d1", { action: "decline" })).status).toBe(200);
    expect((await act("fr-d2", { as: "performer", action: "decline" })).status).toBe(200);
  });

  it("друга сторона не приймає стару пропозицію боржника; стороння людина про борг не дізнається", async () => {
    await proposed({ id: "fr-d3", owner: "fr-debtor", performer: "fr-maker" });
    await proposed({ id: "fr-d4", owner: "fr-clean", performer: "fr-debtor", proposedBy: "performer" });
    as("fr-maker");
    expect(await codeOf(await act("fr-d3", { as: "performer", action: "accept" }))).toBe("fee_overdue_counterparty");
    as("fr-clean");
    expect(await codeOf(await act("fr-d4", { action: "accept" }))).toBe("fee_overdue_counterparty");
    as("fr-new");
    expect((await act("fr-d3", { as: "performer", action: "accept" })).status).toBe(404);
    expect((await act("fr-d3", { action: "accept" })).status).toBe(404);
  });

  it("прийнята угода й наявна розмова працюють", async () => {
    await seedDeal({ id: "fr-live", owner: "fr-debtor", performer: "fr-maker", status: "accepted", stages: ["pending"] });
    as("fr-debtor");
    expect((await act("fr-live", { action: "claim_paid" })).status).toBe(200);
    expect((await talk("fr-maker")).status).toBe(201);
    expect((await MESSAGE(jsonRequest("POST", { text: "Привіт" }), ctxOf({ id: "fr-conv" }))).status).toBe(201);
  });

  it("нову розмову боржник не починає: ні написати виконавцю, ні першим відгуком", async () => {
    as("fr-debtor");
    expect(await codeOf(await talk("fr-new"))).toBe("fee_overdue");
    expect(await getDb().select().from(conversations).where(eq(conversations.performerUserId, "fr-new"))).toEqual([]);
    const foreign = await openRequest("fr-new");
    expect(await codeOf(await respond(foreign.id))).toBe("fee_overdue");
    // Замовник, з яким розмова вже є: відгук проходить.
    const known = await openRequest("fr-clean");
    expect((await respond(known.id)).status).toBe(200);
    // Боржнику пишуть інші: це не його нова розмова.
    as("fr-new");
    expect((await talk("fr-debtor")).status).toBe(201);
  });

  it("«Комісія платформи» каже, що обмежено", async () => {
    as("fr-debtor");
    expect(await (await FEES(new Request("https://x/api/fees"), ctxOf({}))).json()).toMatchObject({ restriction: { overdueKop: 5000 } });
    as("fr-clean");
    expect(await (await FEES(new Request("https://x/api/fees"), ctxOf({}))).json()).toMatchObject({ restriction: null });
  });

  it("банк не відповів під час оплати: годину не обмежуємо; новий рахунок повертає обмеження", async () => {
    as("fr-debtor");
    const publish = async () => (await PUBLISH(jsonRequest("POST", { text: "Потрібен сайт для кав'ярні" }))).status;
    const pay = async () => (await PAY(jsonRequest("POST", {}))).status;
    bank.create.mockRejectedValueOnce(new Error("timeout"));
    expect(await pay()).toBe(502);
    expect(await publish()).toBe(201);
    await ctx.db.prepare("update auth_attempts set created_at = created_at - ? where key = 'feeBankDown:fr-debtor'").bind(FEE_BANK_DOWN_MS + 1).run();
    expect(await publish()).toBe(409);
    bank.create.mockRejectedValueOnce(new Error("timeout"));
    await pay();
    bank.create.mockResolvedValueOnce({ invoiceId: "fr-new-bank", pageUrl: "https://pay.example/1" });
    expect(await pay()).toBe(201);
    expect(await publish()).toBe(409);
    await getDb().delete(feeInvoices).where(eq(feeInvoices.userId, "fr-debtor"));
  });

  it("не обмежуємо без токена банку, з рахунком в обробці, під спором і з вимкненим прапорцем", async () => {
    as("fr-debtor");
    const publish = async () => (await PUBLISH(jsonRequest("POST", { text: "Потрібен сайт для кав'ярні" }))).status;
    delete process.env.MONOBANK_TOKEN;
    expect(await publish()).toBe(201);
    process.env.MONOBANK_TOKEN = "test-token";
    await getDb().insert(feeInvoices).values({ id: "fr-inv", userId: "fr-debtor", invoiceId: "fr-bank", amount: 5000, status: "processing", createdAt: Date.now() });
    expect(await publish()).toBe(201);
    await getDb().update(feeInvoices).set({ status: "failure" }).where(eq(feeInvoices.id, "fr-inv"));
    expect(await publish()).toBe(409);
    await proposed({ id: "fr-disputed", owner: "fr-debtor", performer: "fr-maker" });
    await getDb().insert(feeDisputes).values({ id: "fr-dis", dealId: "fr-disputed", stageId: "s1", round: 0, customerUserId: "fr-debtor", openedByUserId: "fr-debtor", side: "customer", reason: "Я не платив за цей етап", createdAt: Date.now() });
    await getDb().update(feeEntries).set({ dealId: "fr-disputed" }).where(eq(feeEntries.id, "fr-old"));
    expect(await publish()).toBe(201);
    await getDb().delete(feeDisputes).where(eq(feeDisputes.id, "fr-dis"));
    await saveFeatureSetting({ name: "fee_restrict", setting: { mode: "off", users: [] }, adminEmail: "admin@example.com" });
    expect(await publish()).toBe(201);
  });
});
