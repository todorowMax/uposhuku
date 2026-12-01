// Рішення модератора у спорі щодо комісії: другий фактор, обидва рішення, коригування журналу, повторна оплата етапу
// й картка в адмінці. D1 справжній (miniflare).

import { and, asc, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const admin = vi.hoisted(() => ({ user: null as { id: string; email: string } | null }));
const notify = vi.hoisted(() => vi.fn());
const mail = vi.hoisted(() => ({ sendAdminNotice: vi.fn(async () => undefined) }));
vi.mock("@/lib/server/admin", () => ({ getAdmin: async () => admin.user }));
vi.mock("@/lib/server/notify", () => ({ notifyLater: notify }));
vi.mock("@/lib/server/mail", () => mail);
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { POST as DECIDE } from "@/app/api/admin/fee-disputes/[id]/decision/route";
import { feeDisputes, feeEntries, messages } from "@/db/schema";
import { decodeBase32, totpCode } from "@/lib/admin/totp";
import { isFeeOverdue } from "@/lib/fees/due";
import { FEE_UNDO_MS } from "@/lib/fees/marks";
import type { Deal } from "@/lib/deals/types";
import { deleteBlockers } from "@/lib/server/account-delete";
import { getDisputeCard, openFeeDisputeItems } from "@/lib/server/admin-repo";
import { getDb } from "@/lib/server/db";
import { actAsPerformer, actOnDeal, deliverStage, getDealById, proposeDeal } from "@/lib/server/deal-repo";
import { bookPendingFees } from "@/lib/server/fee-booking";
import { decideFeeDispute, openFeeDispute } from "@/lib/server/fee-dispute-repo";
import { feeAccount, feeDueEntries } from "@/lib/server/fee-repo";
import { saveFeatureSetting } from "@/lib/server/features";
import { makeUser, useTestD1 } from "../helpers/d1";
import { ctxOf, jsonRequest } from "../helpers/route-fixtures";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const T0 = Date.parse("2026-11-20T10:00:00Z");
const END = T0 + FEE_UNDO_MS;
const YEAR_LATER = T0 + 365 * 86_400_000;
const COMMENT = "Перевірено листування й чек.";

beforeAll(async () => {
  ctx = await useTestD1();
  await makeUser(ctx.db, "fx-admin");
  await saveFeatureSetting({ name: "postpaid_fee", setting: { mode: "on", users: [] }, adminEmail: "admin@example.com" });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(() => {
  admin.user = { id: "fx-admin", email: "fx-admin@example.com" };
  notify.mockReset();
  mail.sendAdminNotice.mockClear();
});
afterEach(() => {
  delete process.env.ADMIN_TOTP_SECRET;
  delete process.env.ADMIN_EMAILS;
});

let counter = 0;
const ok = <T,>(result: T | string | null): T => {
  if (!result || typeof result === "string") throw new Error(String(result));
  return result;
};
/** Пара з прийнятою угодою на один етап, позначка замовника стоїть. */
const claimedPair = async () => {
  counter += 1;
  const customer = `fx-cust-${counter}`;
  const performer = `fx-perf-${counter}`;
  await makeUser(ctx.db, customer);
  await makeUser(ctx.db, performer);
  const party = { id: `me-${performer}`, name: "Виконавець", avatarIndex: 0, specialty: "", fop: false };
  const created = ok(await proposeDeal(customer, { requestId: `fx-r${counter}`, responseId: `fx-x${counter}`, method: "direct", performer: party, stages: [{ title: "Макет", amount: 1000, days: 5 }] }, { safeEnabled: false, now: T0 - 1000 }));
  ok(await actAsPerformer(performer, created.id, "accept", undefined, T0 - 500));
  const dealId = created.id;
  const stageId = created.stages[0].id;
  const claim = async (now = T0) => ok<Deal>(await actOnDeal(customer, dealId, "claim_paid", stageId, now));
  await claim();
  return {
    customer,
    performer,
    dealId,
    stageId,
    claim,
    receive: async (now: number) => ok<Deal>(await actAsPerformer(performer, dealId, "confirm_paid", stageId, now)),
    dispute: async (userId: string, now: number) => ok(await openFeeDispute({ userId, dealId, stageId, reason: "Грошей на картці немає.", now })).disputeId,
    stage: async () => (await getDealById(dealId))!.stages[0],
    entries: () => getDb().select().from(feeEntries).where(eq(feeEntries.dealId, dealId)).orderBy(asc(feeEntries.createdAt)),
  };
};
const decide = (id: string, decision: "paid" | "not_paid", now: number) => decideFeeDispute({ id, decision, adminEmail: "fx-admin@example.com", comment: COMMENT, now });
const disputeRow = async (id: string) => (await getDb().select().from(feeDisputes).where(eq(feeDisputes.id, id)))[0];

describe("рішення «платіж був»", () => {
  it("незаписана комісія записується, спір закрито з тим, хто, коли й чому; другий раз не вирішити й не оскаржити", async () => {
    const p = await claimedPair();
    const id = await p.dispute(p.performer, T0 + 1);
    expect(ok(await decide(id, "paid", T0 + 2000)).deal.stages[0]).toMatchObject({ status: "claimed", feeDispute: { status: "paid" }, feeBookedAt: new Date(T0 + 2000).toISOString() });
    expect(await p.entries()).toMatchObject([{ kind: "accrual", amount: 5000 }]);
    expect(await disputeRow(id)).toMatchObject({ status: "paid", decidedAt: T0 + 2000, decidedByEmail: "fx-admin@example.com", decideComment: COMMENT });
    expect(await decide(id, "not_paid", T0 + 3000)).toMatch(/уже закрито/);
    expect(await openFeeDispute({ userId: p.performer, dealId: p.dealId, stageId: p.stageId, reason: "Ще раз те саме пояснення.", now: T0 + 3000 })).toMatch(/платіж був/);
    expect(await p.entries()).toHaveLength(1);
  });

  it("записана комісія лишається і знову має строк", async () => {
    const p = await claimedPair();
    await p.receive(T0 + 1000);
    const id = await p.dispute(p.customer, T0 + 2000);
    ok(await decide(id, "paid", T0 + 3000));
    expect(await p.entries()).toHaveLength(1);
    expect(isFeeOverdue(await feeDueEntries(p.customer), YEAR_LATER)).toBe(true);
  });
});

describe("рішення «платежу не було»", () => {
  it("незаписану комісію не буде записано, етап знову pending, блокерів спору немає", async () => {
    const p = await claimedPair();
    const id = await p.dispute(p.performer, T0 + 1);
    ok(await decide(id, "not_paid", T0 + 2000));
    expect(await p.stage()).toMatchObject({ status: "pending", feeRound: 1, feeDispute: { status: "not_paid" } });
    expect(await p.stage()).not.toHaveProperty("claimedAt");
    expect(await p.stage()).not.toHaveProperty("paidMark");
    await bookPendingFees(END + 1);
    expect(await p.entries()).toEqual([]);
    expect(await deleteBlockers(p.customer)).toEqual([]);
  });

  it("записану знімає коригування без рахунку банку; справжня оплата нараховується знову, а строк рахується від неї", async () => {
    const p = await claimedPair();
    await p.receive(T0 + 1000);
    ok(await deliverStage({ performerUserId: p.performer, dealId: p.dealId, stageId: p.stageId, now: T0 + 1100 }));
    expect(ok(await actOnDeal(p.customer, p.dealId, "release", p.stageId, T0 + 1200)).status).toBe("completed");
    const id = await p.dispute(p.customer, T0 + 2000);
    const done = ok(await decide(id, "not_paid", T0 + 3000));
    expect(done.deal.status).toBe("accepted");
    expect(done.deal.stages[0]).not.toHaveProperty("releasedAt");
    expect(done.deal.stages[0]).not.toHaveProperty("feeBookedAt");
    expect(await p.entries()).toMatchObject([
      { kind: "accrual", amount: 5000, round: 0 },
      { id: `fee_void_${id}`, kind: "adjustment", amount: -5000, round: 0, invoiceId: null, createdBy: "fx-admin@example.com" },
    ]);
    expect(await feeAccount(p.customer)).toMatchObject({ balanceKop: 0, dueAt: null });

    const again = Date.parse("2027-02-10T10:00:00Z");
    await p.claim(again);
    await p.receive(again + 1000);
    expect((await p.entries()).filter((entry) => entry.kind === "accrual")).toMatchObject([{ round: 0 }, { round: 1, amount: 5000 }]);
    expect(await feeAccount(p.customer)).toMatchObject({ balanceKop: 5000, dueAt: "2027-04-14T20:59:59.999Z" });
    expect((await p.stage()).feeDispute).toBeUndefined();
  });

  it("скасування старішого нарахування не переносить кредит на нього: строк іншого боргу не зсувається", async () => {
    const p = await claimedPair();
    await p.receive(T0 + 1000);
    // Старіший борг тієї самої людини з іншої угоди.
    await getDb().insert(feeEntries).values({ id: `fee_older_${counter}`, userId: p.customer, kind: "accrual", amount: 5000, dealId: "older", stageId: "s1", createdBy: "system", createdAt: Date.parse("2026-05-10T10:00:00Z") });
    const id = await p.dispute(p.customer, T0 + 2000);
    ok(await decide(id, "not_paid", T0 + 3000));
    expect((await feeAccount(p.customer)).dueAt).toBe("2026-07-14T20:59:59.999Z");
  });
});

describe("POST /api/admin/fee-disputes/:id/decision", () => {
  const send = (id: string, body: unknown) => DECIDE(jsonRequest("POST", body), ctxOf({ id }));
  const rows = () => getDb().select().from(messages);

  it("лише адміністратор і лише з кодом другого фактора; без коду нічого не змінюється", async () => {
    const p = await claimedPair();
    const id = await p.dispute(p.performer, T0 + 1);
    process.env.ADMIN_TOTP_SECRET = SECRET;
    process.env.ADMIN_EMAILS = "owner@example.com";
    const body = { decision: "not_paid", comment: COMMENT };
    admin.user = null;
    expect((await send(id, body)).status).toBe(404);
    admin.user = { id: "fx-admin", email: "fx-admin@example.com" };
    expect((await send(id, { ...body, decision: "refund" })).status).toBe(400);
    expect((await send(id, { ...body, comment: "ок" })).status).toBe(400);
    expect((await send(id, body)).status).toBe(403);
    expect((await send(id, { ...body, totp: "000000" })).status).toBe(403);
    expect((await disputeRow(id)).status).toBe("open");

    const totp = await totpCode(decodeBase32(SECRET)!, Math.floor(Date.now() / 30_000));
    expect((await send(id, { ...body, totp })).status).toBe(200);
    expect((await disputeRow(id)).status).toBe("not_paid");
    expect(mail.sendAdminNotice).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls.map((call) => call[0]).sort()).toEqual([p.customer, p.performer].sort());
    expect((await rows()).map((message) => message.text).join("\n")).toContain(`платежу не було, етап знову чекає оплати. Коментар модератора: ${COMMENT}`);
    expect((await send("fdp_nothing", { ...body, totp: await totpCode(decodeBase32(SECRET)!, Math.floor(Date.now() / 30_000) + 1) })).status).toBe(404);
  });

  it("черга й картка модератора показують спір із контекстом угоди", async () => {
    const p = await claimedPair();
    const id = await p.dispute(p.performer, T0 + 1);
    expect((await openFeeDisputeItems()).find((item) => item.id === id)).toMatchObject({ stageTitle: "Макет", stageAmount: 1000, side: "performer", reason: "Грошей на картці немає.", bookedKop: null });
    expect(await getDisputeCard(p.dealId)).toMatchObject({ deal: { id: p.dealId } });
    ok(await decide(id, "paid", T0 + 2000));
    expect((await openFeeDisputeItems()).some((item) => item.id === id)).toBe(false);
    expect(await getDb().select().from(feeEntries).where(and(eq(feeEntries.dealId, p.dealId), eq(feeEntries.kind, "adjustment")))).toEqual([]);
  });
});
