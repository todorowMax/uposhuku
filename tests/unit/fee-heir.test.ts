// Борг комісії видаленого акаунта (lib/server/fee-heir.ts): відбиток пошти на «могилі», перенесення на новий акаунт з
// тією самою поштою (вхід за кодом і через Google), пізні записи за старими угодами. D1 справжній (miniflare).

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => vi.fn());
vi.mock("next/headers", async () => (await import("../helpers/cookie-jar")).nextHeadersMock());
vi.mock("@/lib/server/mail", async () => ({ ...(await vi.importActual<Record<string, unknown>>("@/lib/server/mail")), sendLoginCode: sent }));
vi.mock("@/lib/server/notify", () => ({ notifyLater: vi.fn(), notifyUser: vi.fn() }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { feeDisputes, feeEntries, feeInvoices, feeReminders, users } from "@/db/schema";
import { dueDateOf } from "@/lib/fees/due";
import { deleteAccount } from "@/lib/server/account-delete";
import { buildAccountExport } from "@/lib/server/account-export";
import { loginWithGoogle, startEmailLogin, verifyEmailLogin } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { bookDueFees } from "@/lib/server/fee-booking";
import { openFeeDispute } from "@/lib/server/fee-dispute-repo";
import { feeAccount, feeDueEntries } from "@/lib/server/fee-repo";
import { codeSentTo, userIdOf } from "../helpers/auth-flow";
import { seedDeal } from "../helpers/account-fixtures";
import { makeUser, useTestD1 } from "../helpers/d1";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const ACCRUED = Date.parse("2026-05-10T10:00:00Z");

beforeAll(async () => {
  ctx = await useTestD1();
  await makeUser(ctx.db, "hr-perf");
});
afterAll(async () => {
  for (const name of ["RESEND_API_KEY", "AUTH_SECRET"]) delete process.env[name];
  await ctx.close();
});
beforeEach(() => {
  process.env.RESEND_API_KEY = "test-key";
  process.env.AUTH_SECRET = "h".repeat(40);
  sent.mockReset();
});

const rowOf = async (id: string) => (await getDb().select().from(users).where(eq(users.id, id)))[0];
const entriesOf = (userId: string) => getDb().select().from(feeEntries).where(eq(feeEntries.userId, userId)).orderBy(feeEntries.createdAt, feeEntries.id);

/** Боржник: угода з етапом, нарахування, рахунок у банку, закритий спір і позначка нагадування. */
const debtor = async (id: string, amount = 5000) => {
  await makeUser(ctx.db, id);
  const deal = await seedDeal({ id: `${id}-deal`, owner: id, performer: "hr-perf", status: "completed", stages: ["released"] });
  await getDb().insert(feeEntries).values({ id: `${id}-acc`, userId: id, kind: "accrual", amount, dealId: deal.id, stageId: deal.stages[0].id, createdBy: "system", createdAt: ACCRUED });
  await getDb().insert(feeInvoices).values({ id: `${id}-inv`, userId: id, invoiceId: `${id}-bank`, amount, status: "failure", createdAt: ACCRUED + 1 });
  await getDb().insert(feeDisputes).values({ id: `${id}-dis`, dealId: deal.id, stageId: deal.stages[0].id, round: 0, customerUserId: id, openedByUserId: id, side: "customer", reason: "Я не платив за цей етап", status: "paid", createdAt: ACCRUED + 2 });
  await getDb().insert(feeReminders).values({ userId: id, dueAt: "2026-07-14T20:59:59.999Z", stage: "late7", createdAt: ACCRUED });
  return deal;
};

const signInByCode = async (email: string) => {
  await startEmailLogin(email, `ip-${email}`);
  return verifyEmailLogin(email, codeSentTo(sent, email), `ip-${email}`);
};

describe("видалення боржника", () => {
  it("лишає лише відбиток пошти з ключем AUTH_SECRET; без боргу відбитка немає", async () => {
    await debtor("hr-a");
    await makeUser(ctx.db, "hr-clean");
    expect(await deleteAccount("hr-a")).toEqual({ kind: "deleted" });
    expect(await deleteAccount("hr-clean")).toEqual({ kind: "deleted" });
    const grave = await rowOf("hr-a");
    expect(grave.feeEmailHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(grave)).not.toContain("hr-a@example.com");
    expect((await rowOf("hr-clean")).feeEmailHash).toBeNull();
    expect(await getDb().select().from(feeReminders).where(eq(feeReminders.userId, "hr-a"))).toEqual([]);
    expect(await entriesOf("hr-a")).toHaveLength(1);
  });

  it("запис комісії, що раніше не вдався, дописується перед видаленням і теж дає відбиток", async () => {
    await makeUser(ctx.db, "hr-late");
    const deal = await seedDeal({ id: "hr-late-deal", owner: "hr-late", performer: "hr-perf", status: "completed", stages: ["released"] });
    await ctx.db.prepare("update deals set data = ? where id = ?").bind(JSON.stringify({ ...deal, fee: { rateBp: 500 } }), deal.id).run();
    await deleteAccount("hr-late");
    expect(await entriesOf("hr-late")).toMatchObject([{ kind: "accrual", amount: 2500 }]);
    expect((await rowOf("hr-late")).feeEmailHash).not.toBeNull();
  });
});

describe("новий акаунт із тією самою поштою", () => {
  it("вхід за кодом: журнал, рахунки й спори переходять з датами, з приміткою на екрані «Комісія платформи», один раз", async () => {
    await debtor("hr-b");
    await deleteAccount("hr-b");
    // Інший ключ: зв'язку немає.
    process.env.AUTH_SECRET = "z".repeat(40);
    await startEmailLogin("hr-b@example.com", "ip-rotated");
    await verifyEmailLogin("hr-b@example.com", codeSentTo(sent, "hr-b@example.com"), "ip-rotated");
    const heir = await userIdOf("hr-b@example.com");
    expect(await entriesOf(heir)).toEqual([]);
    process.env.AUTH_SECRET = "h".repeat(40);
    await ctx.db.prepare("delete from email_codes").run();
    expect((await signInByCode("hr-b@example.com")).id).toBe(heir);
    const moved = await entriesOf(heir);
    expect(moved.map((row) => [row.id, row.amount])).toEqual([
      ["hr-b-acc", 5000],
      ["fee_move_hr-b", 0],
    ]);
    expect(moved[0].createdAt).toBe(ACCRUED);
    expect(await entriesOf("hr-b")).toEqual([]);
    expect(await getDb().select().from(feeInvoices).where(eq(feeInvoices.userId, heir))).toMatchObject([{ id: "hr-b-inv", createdAt: ACCRUED + 1 }]);
    expect(await getDb().select().from(feeDisputes).where(eq(feeDisputes.customerUserId, heir))).toMatchObject([{ id: "hr-b-dis", openedByUserId: "hr-b" }]);
    expect(await rowOf("hr-b")).toMatchObject({ feeHeirUserId: heir, feeEmailHash: null });
    // Строк лишився від старого нарахування, а на екрані «Комісія платформи» є примітка й номер угоди без назви чужого етапу.
    expect(dueDateOf(await feeDueEntries(heir))).toBe("2026-07-14T20:59:59.999Z");
    const view = await feeAccount(heir);
    expect(view.balanceKop).toBe(5000);
    expect(view.entries[0]).toMatchObject({ amountKop: 0, note: "Перенесено борг комісії з видаленого акаунта з тією самою поштою" });
    expect(view.entries[1]).toMatchObject({ dealNumber: expect.stringMatching(/^#/), stageTitle: null });
    // Повторний вхід нічого не додає.
    await ctx.db.prepare("delete from email_codes").run();
    await signInByCode("hr-b@example.com");
    expect(await entriesOf(heir)).toHaveLength(2);
  });

  it("вхід через Google забирає борг так само", async () => {
    await debtor("hr-c");
    await deleteAccount("hr-c");
    const user = await loginWithGoogle({ googleId: "g-hr-c", email: "HR-C@example.com", name: null, picture: null });
    expect(user.id).not.toBe("hr-c");
    expect((await entriesOf(user.id)).map((row) => row.id)).toEqual(["hr-c-acc", "fee_move_hr-c"]);
    await loginWithGoogle({ googleId: "g-hr-c", email: "hr-c@example.com", name: null, picture: null });
    expect(await entriesOf(user.id)).toHaveLength(2);
  });

  it("запис і спір за старою угодою після перенесення йдуть спадкоємцю; ланцюжок видалень веде до останнього", async () => {
    const deal = await debtor("hr-d");
    await deleteAccount("hr-d");
    const first = await loginWithGoogle({ googleId: "g-hr-d", email: "hr-d@example.com", name: null, picture: null });
    await deleteAccount(first.id);
    const second = await loginWithGoogle({ googleId: "g-hr-d2", email: "hr-d@example.com", name: null, picture: null });
    expect((await rowOf("hr-d")).feeHeirUserId).toBe(second.id);
    const later = { ...deal, fee: { rateBp: 500 }, stages: [...deal.stages, { ...deal.stages[0], id: "s-new", fundedAt: new Date(ACCRUED).toISOString() }] };
    await ctx.db.prepare("update deals set data = ? where id = ?").bind(JSON.stringify(later), deal.id).run();
    await bookDueFees(deal.id, ACCRUED + 10);
    expect((await entriesOf(second.id)).filter((row) => row.stageId === "s-new")).toHaveLength(1);
    expect(await entriesOf("hr-d")).toEqual([]);
    const opened = await openFeeDispute({ userId: "hr-perf", dealId: deal.id, stageId: "s-new", reason: "Грошей я так і не отримав", now: ACCRUED + 20 });
    expect(typeof opened).toBe("object");
    expect(await getDb().select().from(feeDisputes).where(eq(feeDisputes.stageId, "s-new"))).toMatchObject([{ customerUserId: second.id }]);
    // Чужу причину спору виписка не віддає, свою віддає тому, хто писав.
    const disputesOf = async (userId: string) => ((await buildAccountExport(userId)).platformFee as { disputes: Record<string, unknown>[] }).disputes;
    const mine = await disputesOf(second.id);
    expect(mine).toHaveLength(2);
    expect(mine.every((item) => !("reason" in item))).toBe(true);
    expect(await disputesOf("hr-perf")).toMatchObject([{ reason: "Грошей я так і не отримав", status: "open" }]);
  });

  it("сплачений після видалення борг не переноситься", async () => {
    await debtor("hr-e");
    await deleteAccount("hr-e");
    await getDb().insert(feeEntries).values({ id: "hr-e-pay", userId: "hr-e", kind: "payment", amount: -5000, invoiceId: "hr-e-paid", createdBy: "system", createdAt: ACCRUED + 5 });
    const user = await loginWithGoogle({ googleId: "g-hr-e", email: "hr-e@example.com", name: null, picture: null });
    expect(await entriesOf(user.id)).toEqual([]);
  });
});
