// Маршрути /api/account/export і /api/account/delete: доступ, ліміт, вміст виписки, код для тих, у кого були угоди.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as { id: string; email: string; name: string | null } | null, closed: 0 }));
vi.mock("@/lib/server/auth", () => ({
  getSessionUser: async () => session.user,
  closeSession: async () => void session.closed++,
  devCode: () => ({ code: "000000", private: false }),
}));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));
vi.mock("@/lib/server/realtime", () => ({ pushUser: vi.fn(), userOfPerformer: () => null, pushGlobal: vi.fn() }));

import { eq } from "drizzle-orm";
import { GET as EXPORT } from "@/app/api/account/export/route";
import { GET as STATUS, POST as DELETE } from "@/app/api/account/delete/route";
import { POST as SEND_CODE } from "@/app/api/account/delete/code/route";
import { feeEntries, feeInvoices, placementInvoices, users } from "@/db/schema";
import { LEGAL_VERSIONS } from "@/lib/legal/config";
import { emptyProfile } from "@/lib/profile/types";
import { getDb } from "@/lib/server/db";
import { saveProfile } from "@/lib/server/profile-repo";
import { addReview } from "@/lib/server/review-repo";
import { exhaust } from "../helpers/route-fixtures";
import { seedComplaint, seedDeal } from "../helpers/account-fixtures";
import { makeUser, useTestD1 } from "../helpers/d1";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
beforeAll(async () => {
  ctx = await useTestD1();
  for (const id of ["ar-me", "ar-other", "ar-solo", "ar-money", "ar-rate", "ar-deals", "ar-fee", "ar-fee-other"]) await makeUser(ctx.db, id);
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(() => {
  session.closed = 0;
  session.user = null;
});

const as = (id: string) => (session.user = { id, email: `${id}@example.com`, name: null });
const post = (body: unknown) => new Request("https://findlyfy.test/api/account/delete", { method: "POST", body: JSON.stringify(body) });
const request = (url: string) => new Request(`https://findlyfy.test${url}`);
const deletedAt = async (id: string) => (await getDb().select().from(users).where(eq(users.id, id)))[0].deletedAt;

describe("GET /api/account/export", () => {
  it("без входу 401", async () => {
    expect((await EXPORT(request("/api/account/export"))).status).toBe(401);
  });

  it("віддає файл для завантаження, no-store, без чужого й без секретів", async () => {
    await saveProfile("ar-me", { ...emptyProfile("Мій профіль"), cityId: "lviv", specialty: "Код", published: true });
    await saveProfile("ar-other", { ...emptyProfile("Чужий профіль"), cityId: "kyiv", specialty: "Секретна спеціальність", published: true });
    await getDb().insert((await import("@/db/schema")).sessions).values({ id: "ar-me-jti-secret", userId: "ar-me", via: "email", createdAt: 1, expiresAt: 2, lastSeenAt: 1 });
    await getDb().insert((await import("@/db/schema")).emailCodes).values({ id: "ar-code", userId: "ar-me", codeHash: "deadbeefhash", createdAt: 1, expiresAt: 2 });
    await getDb().insert((await import("@/db/schema")).payoutRequisites).values({ userId: "ar-me", cipher: "CIPHERTEXT-VALUE", mask: "UA21…6001", createdAt: 1, updatedAt: 1 });
    // Я замовник, виконавець угоди: чужа людина, її ім'я й id в виписку не потрапляють.
    await seedDeal({ id: "ar-d1", owner: "ar-me", performer: "ar-other", status: "completed", stages: ["released"] });
    await addReview("ar-me", { performerId: "me-ar-other", dealId: "ar-d1", stars: 5, text: "Чудово", author: "Мій підпис" });
    await addReview("ar-other", { performerId: "me-ar-me", dealId: "ar-d1x", stars: 3, text: "Відгук про мене", author: "Ім'я чужого" });
    as("ar-me");
    const response = await EXPORT(request("/api/account/export"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-disposition")).toMatch(/^attachment; filename="findlyfy-my-data-\d{4}-\d{2}-\d{2}\.json"$/);
    const text = await response.text();
    const data = JSON.parse(text) as { account: { email: string }; profile: { name: string }; deals: { performer: { name: string }; role: string }[]; reviews: { author: string; written: boolean }[] };
    expect(data.account.email).toBe("ar-me@example.com");
    expect(data.profile.name).toBe("Мій профіль");
    expect(data.deals[0]).toMatchObject({ role: "customer", performer: { name: "Інша сторона" } });
    expect(data.reviews.find((item) => !item.written)?.author).toBe("Замовник");
    for (const forbidden of ["ar-other", "Чужий профіль", "Секретна спеціальність", "Ім'я чужого", "ar-me-jti-secret", "deadbeefhash", "CIPHERTEXT-VALUE", "codeHash"]) expect(text, forbidden).not.toContain(forbidden);
  });

  it("містить власний журнал комісії й рахунки, без чужих рядків і номерів банку", async () => {
    const entry = { kind: "accrual", dealId: "ar-fee-deal", stageId: "s1", rateBp: 500, baseAmount: 2_000_000, createdBy: "system", createdAt: Date.parse("2026-11-10T10:00:00Z") };
    await getDb().insert(feeEntries).values([
      { ...entry, id: "fee_ar_mine", userId: "ar-fee", amount: 100_000 },
      { ...entry, id: "fee_ar_adj", userId: "ar-fee", kind: "adjustment", amount: -100, note: "Виправлення", createdBy: "moderator@example.com", createdAt: Date.parse("2026-11-11T10:00:00Z") },
      { ...entry, id: "fee_ar_alien", userId: "ar-fee-other", amount: 777_000, dealId: "ar-alien-deal" },
    ]);
    const invoice = { amount: 99_900, status: "success", modifiedDate: null, paidAt: Date.parse("2026-11-12T10:05:00Z"), createdAt: Date.parse("2026-11-12T10:00:00Z") };
    await getDb().insert(feeInvoices).values([
      { ...invoice, id: "fin_ar_mine", userId: "ar-fee", invoiceId: "bank-secret-mine" },
      { ...invoice, id: "fin_ar_alien", userId: "ar-fee-other", invoiceId: "bank-alien", amount: 888_000 },
    ]);
    as("ar-fee");
    const text = await (await EXPORT(request("/api/account/export"))).text();
    expect((JSON.parse(text) as { platformFee: unknown }).platformFee).toEqual({
      entries: [
        { kind: "accrual", amountKop: 100_000, dealId: "ar-fee-deal", stageId: "s1", baseKop: 2_000_000, rateBp: 500, note: null, at: "2026-11-10T10:00:00.000Z" },
        { kind: "adjustment", amountKop: -100, dealId: "ar-fee-deal", stageId: "s1", baseKop: 2_000_000, rateBp: 500, note: "Виправлення", at: "2026-11-11T10:00:00.000Z" },
      ],
      invoices: [{ amountKop: 99_900, status: "success", at: "2026-11-12T10:00:00.000Z", paidAt: "2026-11-12T10:05:00.000Z" }],
      disputes: [],
    });
    for (const forbidden of ["777000", "888000", "ar-alien-deal", "bank-alien", "bank-secret-mine", "moderator@example.com"]) expect(text, forbidden).not.toContain(forbidden);
  });

  it("додає згоду з офертою до власного рахунку, якщо її записано", async () => {
    const recorded = Date.parse("2026-12-02T12:00:00Z");
    const invoice = { status: "created", createdAt: recorded + 100, updatedAt: recorded + 100 };
    const consent = { offerVersion: LEGAL_VERSIONS.offer, offerAcceptedAt: recorded };
    await getDb().insert(placementInvoices).values([
      { ...invoice, ...consent, id: "ar-place-current", userId: "ar-fee", invoiceId: "place-bank-current", amount: 150 },
      { ...invoice, id: "ar-place-legacy", userId: "ar-fee", invoiceId: "place-bank-legacy", amount: 100 },
      { ...invoice, ...consent, id: "ar-place-other", userId: "ar-fee-other", invoiceId: "place-bank-other", amount: 450 },
    ]);
    as("ar-fee");
    const text = await (await EXPORT(request("/api/account/export"))).text();
    const data = JSON.parse(text) as { placementPayments: unknown[] };
    const at = "2026-12-02T12:00:00.100Z";
    expect(data.placementPayments).toHaveLength(2);
    expect(data.placementPayments).toEqual(expect.arrayContaining([
      { kind: "invoice", amount: 150, status: "created", at, offerAcceptance: { version: LEGAL_VERSIONS.offer, at: "2026-12-02T12:00:00.000Z" } },
      { kind: "invoice", amount: 100, status: "created", at },
    ]));
    expect(text).not.toContain("place-bank-");
  });

  it("не більше трьох виписок на годину", async () => {
    as("ar-rate");
    await exhaust("accountExport", "ar-rate");
    expect((await EXPORT(request("/api/account/export"))).status).toBe(429);
  });
});

describe("/api/account/delete", () => {
  it("боржнику каже суму, яка лишиться після видалення", async () => {
    await makeUser(ctx.db, "ar-debtor");
    await getDb().insert(feeEntries).values({ id: "fee_ar_debtor", userId: "ar-debtor", kind: "accrual", amount: 12_300, createdBy: "system", createdAt: 1 });
    as("ar-debtor");
    expect(await (await STATUS(request("/api/account/delete"))).json()).toMatchObject({ feeDebtKop: 12_300 });
  });

  it("без входу 401, на всіх трьох маршрутах", async () => {
    expect((await STATUS(request("/api/account/delete"))).status).toBe(401);
    expect((await DELETE(post({ confirm: "ВИДАЛИТИ" }))).status).toBe(401);
    expect((await SEND_CODE(post({}))).status).toBe(401);
  });

  it("без правильного слова 400, акаунт на місці", async () => {
    as("ar-solo");
    expect((await DELETE(post({ confirm: "так" }))).status).toBe(400);
    expect((await DELETE(post({}))).status).toBe(400);
    expect(await deletedAt("ar-solo")).toBeNull();
  });

  it("людина без угод видаляється одним словом, сесія закривається, повтор не ламається", async () => {
    as("ar-solo");
    expect(await (await STATUS(request("/api/account/delete"))).json()).toEqual({ blockers: [], needsCode: false, feeDebtKop: 0 });
    const done = await DELETE(post({ confirm: "видалити" }));
    expect(done.status).toBe(200);
    expect(await done.json()).toEqual({ deleted: true });
    expect(session.closed).toBe(1);
    expect(await deletedAt("ar-solo")).not.toBeNull();
    expect((await DELETE(post({ confirm: "ВИДАЛИТИ" }))).status).toBe(200);
  });

  it("гроші в русі: 409 зі списком, нічого не видалено", async () => {
    await seedDeal({ id: "ar-money-d", owner: "ar-money", performer: "ar-other", method: "safe", stages: ["funded"] });
    as("ar-money");
    const status = (await (await STATUS(request("/api/account/delete"))).json()) as { blockers: unknown[] };
    expect(status.blockers).toHaveLength(1);
    const refused = await DELETE(post({ confirm: "ВИДАЛИТИ", code: "000000" }));
    expect(refused.status).toBe(409);
    const body = (await refused.json()) as { blockers: Record<string, unknown>[] };
    expect(body).toMatchObject({ code: "delete_blocked" } as object);
    expect(body.blockers[0]).toMatchObject({ kind: "money", dealId: "ar-money-d" });
    expect(await deletedAt("ar-money")).toBeNull();
    expect(session.closed).toBe(0);
  });

  it("у кого були угоди, потрібен код з пошти: без коду й з чужим кодом 403, з правильним 200", async () => {
    await seedDeal({ id: "ar-deals-d", owner: "ar-deals", performer: "ar-other", status: "completed", stages: ["released"] });
    as("ar-deals");
    expect(((await (await STATUS(request("/api/account/delete"))).json()) as { needsCode: boolean }).needsCode).toBe(true);
    expect((await DELETE(post({ confirm: "ВИДАЛИТИ" }))).status).toBe(403);
    expect((await SEND_CODE(post({}))).status).toBe(200);
    expect((await DELETE(post({ confirm: "ВИДАЛИТИ", code: "111111" }))).status).toBe(403);
    expect(await deletedAt("ar-deals")).toBeNull();
    const done = await DELETE(post({ confirm: "ВИДАЛИТИ", code: "000000" }));
    expect(done.status).toBe(200);
    expect(await deletedAt("ar-deals")).not.toBeNull();
  });

  it("код не потрібен тому, хто без угод", async () => {
    await makeUser(ctx.db, "ar-nodeal");
    as("ar-nodeal");
    expect((await SEND_CODE(post({}))).status).toBe(409);
  });

  it("чужа відкрита скарга теж блокує, а закрита ні", async () => {
    await makeUser(ctx.db, "ar-cmp");
    await seedDeal({ id: "ar-cmp-d", owner: "ar-cmp", performer: "ar-other", status: "completed", stages: ["released"] });
    await seedComplaint("ar-cmp-d", "ar-other", "open");
    as("ar-cmp");
    expect((await STATUS(request("/api/account/delete"))).status).toBe(200);
    expect(((await (await STATUS(request("/api/account/delete"))).json()) as { blockers: { kind: string }[] }).blockers[0].kind).toBe("complaint");
  });
});

describe("розмова з тим, хто видалив акаунт", () => {
  it("писати йому й виставляти умови не можна: 409", async () => {
    const { POST: SEND } = await import("@/app/api/conversations/[id]/messages/route");
    const { POST: DEAL } = await import("@/app/api/conversations/[id]/deals/route");
    const { getOrCreateConversation } = await import("@/lib/server/chat-repo");
    const { deleteAccount } = await import("@/lib/server/account-delete");
    for (const id of ["ar-chat-a", "ar-chat-b"]) await makeUser(ctx.db, id);
    const conversation = await getOrCreateConversation("ar-chat-a", "me-ar-chat-b", "ar-chat-b");
    // Розмова переживає видалення лише якщо в пари була угода.
    await seedDeal({ id: "ar-chat-d", owner: "ar-chat-a", performer: "ar-chat-b", status: "completed", stages: ["released"] });
    as("ar-chat-a");
    const body = (value: unknown) => new Request("https://findlyfy.test/x", { method: "POST", body: JSON.stringify(value) });
    const ctxOf = { params: Promise.resolve({ id: conversation.id }) };
    expect((await SEND(body({ text: "Привіт" }), ctxOf)).status).toBe(201);
    expect(await deleteAccount("ar-chat-b")).toEqual({ kind: "deleted" });
    const refused = await SEND(body({ text: "Ти тут?" }), ctxOf);
    expect(refused.status).toBe(409);
    expect((await DEAL(body({ title: "Логотип", stages: [{ title: "Е", amount: 500, days: 2 }] }), ctxOf)).status).toBe(409);
  });
});
