// Спори щодо комісії за фактом: хто й коли може відкрити, що відкритий спір робить із нарахуванням і строком,
// видалення акаунта й гонка зі скасуванням. D1 справжній (miniflare), «зараз» передаємо явно.

import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as { id: string; email: string } | null }));
const notify = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/auth", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/server/notify", () => ({ notifyLater: notify }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { POST as FEE_MARK } from "@/app/api/deals/[id]/fee-mark/route";
import { GET as FEES } from "@/app/api/fees/route";
import { feeDisputes, feeEntries, messages } from "@/db/schema";
import { isFeeOverdue } from "@/lib/fees/due";
import { FEE_DISPUTE_DAYS, FEE_UNDO_MS } from "@/lib/fees/marks";
import type { FeeTypes } from "@/lib/fees/fees.types";
import type { Deal } from "@/lib/deals/types";
import { deleteBlockers } from "@/lib/server/account-delete";
import { getDb } from "@/lib/server/db";
import { actAsPerformer, actOnDeal, claimDirectPayment, DEAL_CONFLICT, getDealById, proposeDeal, undoPaymentMark } from "@/lib/server/deal-repo";
import { bookPendingFees } from "@/lib/server/fee-booking";
import { openFeeDispute } from "@/lib/server/fee-dispute-repo";
import { feeDueEntries } from "@/lib/server/fee-repo";
import { saveFeatureSetting } from "@/lib/server/features";
import { holdFirstWrite } from "../helpers/d1-hold";
import { makeUser, useTestD1 } from "../helpers/d1";
import { ctxOf, jsonRequest } from "../helpers/route-fixtures";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const T0 = Date.parse("2026-11-20T10:00:00Z");
const END = T0 + FEE_UNDO_MS;
const DAY = 86_400_000;
const YEAR_LATER = T0 + 365 * DAY;
const REASON = "Гроші на мою картку не надходили.";

beforeAll(async () => {
  ctx = await useTestD1();
  await makeUser(ctx.db, "fd-other");
  await saveFeatureSetting({ name: "postpaid_fee", setting: { mode: "on", users: [] }, adminEmail: "admin@example.com" });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(() => {
  session.user = null;
  notify.mockReset();
});

let counter = 0;
const ok = <T,>(result: T | string | null): T => {
  if (!result || typeof result === "string") throw new Error(String(result));
  return result;
};
/** Своя пара на кожен тест, тож рахунки не змішуються; угода прийнята, етап чекає оплати. */
const pair = async () => {
  counter += 1;
  const customer = `fd-cust-${counter}`;
  const performer = `fd-perf-${counter}`;
  await makeUser(ctx.db, customer);
  await makeUser(ctx.db, performer);
  const party = { id: `me-${performer}`, name: "Виконавець", avatarIndex: 0, specialty: "", fop: false };
  const created = ok(await proposeDeal(customer, { requestId: `fd-r${counter}`, responseId: `fd-x${counter}`, method: "direct", performer: party, stages: [{ title: "Макет", amount: 1000, days: 5 }] }, { safeEnabled: false, now: T0 - 1000 }));
  const deal = ok<Deal>(await actAsPerformer(performer, created.id, "accept", undefined, T0 - 500));
  const dealId = deal.id;
  const stageId = deal.stages[0].id;
  return {
    customer,
    performer,
    dealId,
    stageId,
    claim: async (now = T0) => ok<Deal>(await actOnDeal(customer, dealId, "claim_paid", stageId, now)),
    receive: async (now = T0) => ok<Deal>(await actAsPerformer(performer, dealId, "confirm_paid", stageId, now)),
    dispute: (userId: string, now: number) => openFeeDispute({ userId, dealId, stageId, reason: REASON, now }),
    undo: (userId: string, now: number) => undoPaymentMark({ userId, dealId, stageId, now }),
    stage: async () => (await getDealById(dealId))!.stages[0],
    entries: () => getDb().select().from(feeEntries).where(and(eq(feeEntries.dealId, dealId))),
    rows: () => getDb().select().from(feeDisputes).where(eq(feeDisputes.dealId, dealId)),
  };
};
const account = async (userId: string) => {
  session.user = { id: userId, email: `${userId}@example.com` };
  return (await FEES()).json() as Promise<FeeTypes.Overview>;
};

describe("відкриття спору щодо комісії", () => {
  it("друга сторона відкриває з моменту позначки: незаписана комісія не записується, скасувати вже не можна", async () => {
    const p = await pair();
    await p.claim();
    expect(await p.dispute(p.performer, T0 + 1)).toMatchObject({ side: "performer" });
    expect(await p.stage()).toMatchObject({ status: "claimed", feeDispute: { by: "performer", status: "open" } });
    expect(await p.stage()).not.toHaveProperty("feeDispute.reason");
    expect(await p.rows()).toMatchObject([{ side: "performer", reason: REASON, status: "open", round: 0, customerUserId: p.customer, openedByUserId: p.performer }]);
    expect(await p.undo(p.customer, T0 + 2)).toMatch(/відкрито спір/);
    await bookPendingFees(END + 1);
    expect(await p.entries()).toEqual([]);
    // Один відкритий спір на етап.
    expect(await p.dispute(p.customer, END + 2)).toMatch(/вже на розгляді/);
    expect(await p.rows()).toHaveLength(1);
  });

  it("той, хто позначив, відкриває спір лише коли скасувати вже не можна; замовник заперечує й позначку виконавця", async () => {
    const mine = await pair();
    await mine.claim();
    expect(await mine.dispute(mine.customer, END - 1)).toMatch(/скасуйте позначку/);
    expect(await mine.dispute(mine.customer, END)).toMatchObject({ side: "customer" });

    const theirs = await pair();
    await theirs.receive();
    expect(await theirs.dispute(theirs.performer, T0 + 1)).toMatch(/скасуйте позначку/);
    expect(await theirs.dispute(theirs.customer, T0 + 1)).toMatchObject({ side: "customer" });
  });

  it("чужий отримує null, без позначки, без причини й без комісії в угоді спору немає", async () => {
    const p = await pair();
    expect(await p.dispute(p.customer, T0)).toMatch(/щодо позначеної оплати/);
    await p.claim();
    expect(await p.dispute("fd-other", T0 + 1)).toBeNull();
    expect(await openFeeDispute({ userId: p.performer, dealId: p.dealId, stageId: p.stageId, reason: " ні ", now: T0 + 1 })).toMatch(/Опишіть/);
    expect(await p.rows()).toEqual([]);
  });

  it("після запису комісії є 14 днів, і ні мілісекунди більше", async () => {
    const p = await pair();
    await p.claim();
    await p.receive(T0 + 1000);
    const last = T0 + 1000 + FEE_DISPUTE_DAYS * DAY;
    expect(await p.dispute(p.customer, last + 1)).toMatch(/Строк минув/);
    expect(await p.dispute(p.customer, last)).toMatchObject({ side: "customer" });
  });

  it("записана комісія під спором позначена «на розгляді» і не має строку й прострочення", async () => {
    const p = await pair();
    await p.claim();
    await p.receive(T0 + 1000);
    expect(await account(p.customer)).toMatchObject({ balanceKop: 5000, dueAt: expect.any(String) });
    expect(isFeeOverdue(await feeDueEntries(p.customer), YEAR_LATER)).toBe(true);
    ok(await p.dispute(p.customer, T0 + 2000));
    const state = await account(p.customer);
    expect(state).toMatchObject({ balanceKop: 5000, dueAt: null });
    expect(state.entries).toMatchObject([{ kind: "accrual", disputed: true }]);
    expect(isFeeOverdue(await feeDueEntries(p.customer), YEAR_LATER)).toBe(false);
  });

  it("позначку, підтверджену блокчейном, виконавець теж може оскаржити", async () => {
    const p = await pair();
    ok(await claimDirectPayment({ userId: p.customer, dealId: p.dealId, stageId: p.stageId, via: "wallet", proven: true, now: T0 }));
    expect(await p.dispute(p.performer, T0 + 1)).toMatchObject({ side: "performer" });
  });

  it("відкритий спір не дає видалити акаунт жодній стороні", async () => {
    const p = await pair();
    await p.claim();
    ok(await p.dispute(p.performer, T0 + 1));
    for (const userId of [p.customer, p.performer]) expect((await deleteBlockers(userId)).map((item) => item.kind)).toContain("fee_dispute");
  });

  it("гонка спору зі скасуванням: перемагає той, хто записав першим, і запис спору без етапу не лишається", async () => {
    const p = await pair();
    await p.claim();
    const held = holdFirstWrite(ctx.db, 'insert into "fee_disputes"');
    const loser = p.dispute(p.performer, T0 + 1000);
    await held.reached;
    ok(await p.undo(p.customer, T0 + 1000));
    held.release();
    expect(await loser).toBe(DEAL_CONFLICT);
    expect(await p.rows()).toEqual([]);
    expect(await p.stage()).not.toHaveProperty("feeDispute");
  });

  it("маршрут: 201, причина не потрапляє в чат, сповіщення обом", async () => {
    const p = await pair();
    await p.claim(Date.now());
    const send = (body: unknown) => FEE_MARK(jsonRequest("POST", body), ctxOf({ id: p.dealId }));
    session.user = { id: "fd-other", email: "fd-other@example.com" };
    expect((await send({ action: "dispute", stageId: p.stageId, reason: REASON })).status).toBe(404);
    session.user = { id: p.performer, email: `${p.performer}@example.com` };
    expect((await send({ action: "dispute", stageId: p.stageId })).status).toBe(409);
    expect((await send({ action: "dispute", stageId: p.stageId, reason: REASON })).status).toBe(201);
    expect(notify.mock.calls.map((call) => call[0]).sort()).toEqual([p.customer, p.performer].sort());
    const lines = (await getDb().select().from(messages)).map((message) => message.text).join("\n");
    expect(lines).toContain("відкрито спір щодо оплати етапу «Макет»");
    expect(lines).not.toContain(REASON);
  });
});
