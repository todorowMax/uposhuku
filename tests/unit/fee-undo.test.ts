// Скасування позначки оплати й запис комісії (lib/fees/marks.ts, deal-repo, fee-booking). D1 справжній (miniflare),
// «зараз» передаємо явно, тож строк на скасування керований.

import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as { id: string; email: string } | null }));
const log = vi.hoisted(() => vi.fn());
const notify = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/auth", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/server/notify", () => ({ notifyLater: notify }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: log, logServerError: vi.fn(), serverEvent: vi.fn() }));

import { POST as DEAL_ACTION } from "@/app/api/deals/[id]/route";
import { POST as FEE_MARK } from "@/app/api/deals/[id]/fee-mark/route";
import { deals, feeEntries } from "@/db/schema";
import { FEE_UNDO_MS } from "@/lib/fees/marks";
import type { Deal } from "@/lib/deals/types";
import { getDb } from "@/lib/server/db";
import { actAsPerformer, actOnDeal, claimDirectPayment, DEAL_CONFLICT, deliverStage, getDealById, mutateDeal, proposeDeal, undoPaymentMark } from "@/lib/server/deal-repo";
import { bookPendingFees } from "@/lib/server/fee-booking";
import { saveFeatureSetting } from "@/lib/server/features";
import { holdFirstWrite } from "../helpers/d1-hold";
import { makeUser, useTestD1 } from "../helpers/d1";
import { ctxOf, jsonRequest } from "../helpers/route-fixtures";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const PERFORMER = { id: "me-fu-perf", name: "Виконавець", avatarIndex: 0, specialty: "", fop: false };
const T0 = Date.parse("2026-11-20T10:00:00Z");
const END = T0 + FEE_UNDO_MS;

beforeAll(async () => {
  ctx = await useTestD1();
  for (const id of ["fu-cust", "fu-perf", "fu-other", "fu-plain"]) await makeUser(ctx.db, id);
  await saveFeatureSetting({ name: "postpaid_fee", setting: { mode: "allowlist", users: ["fu-cust@example.com"] }, adminEmail: "admin@example.com" });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(() => {
  session.user = null;
  log.mockReset();
  notify.mockReset();
});

let counter = 0;
const ok = (result: Deal | string | null): Deal => {
  if (!result || typeof result === "string") throw new Error(String(result));
  return result;
};
/** Прийнята пряма угода: перший етап чекає оплати. */
const accepted = async (owner = "fu-cust"): Promise<{ deal: Deal; stageId: string }> => {
  counter += 1;
  const created = ok(await proposeDeal(owner, { requestId: `fu-r${counter}`, responseId: `fu-x${counter}`, method: "direct", performer: PERFORMER, stages: [{ title: "Макет", amount: 1000, days: 5 }, { title: "Верстка", amount: 2000, days: 5 }] }, { safeEnabled: false, now: T0 - 1000 }));
  const deal = ok(await actAsPerformer("fu-perf", created.id, "accept", undefined, T0 - 500));
  return { deal, stageId: deal.stages[0].id };
};
const claim = async (dealId: string, stageId: string, now = T0) => ok(await actOnDeal("fu-cust", dealId, "claim_paid", stageId, now));
const receive = async (dealId: string, stageId: string, now = T0) => ok(await actAsPerformer("fu-perf", dealId, "confirm_paid", stageId, now));
const undo = (userId: string, { deal, stageId }: { deal: string; stageId: string }, now: number) => undoPaymentMark({ userId, dealId: deal, stageId, now });
const entries = (dealId: string) => getDb().select().from(feeEntries).where(and(eq(feeEntries.dealId, dealId), eq(feeEntries.kind, "accrual")));
const stageOf = async (dealId: string) => (await getDealById(dealId))!.stages[0];

describe("скасування позначки", () => {
  it("позначка, поставлена знову після скасування, сповіщає ще раз (інший ключ дедуплікації)", async () => {
    const { deal, stageId } = await accepted();
    session.user = { id: "fu-cust", email: "fu-cust@example.com" };
    const act = async () => {
      expect((await DEAL_ACTION(jsonRequest("POST", { action: "claim_paid", stageId }), ctxOf({ id: deal.id }))).status).toBe(200);
      return notify.mock.calls.at(-1)?.[1] as { key: string };
    };
    const first = await act();
    expect(await undo("fu-cust", { deal: deal.id, stageId }, Date.now())).toMatchObject({ side: "customer" });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await act();
    expect(first.key).toContain(`deal:${deal.id}:claim_paid:`);
    expect(second.key).not.toBe(first.key);
  });

  it("замовник скасовує за 30 хвилин: етап такий самий, як до позначки, з мітками нагадувань, боргу немає; позначити можна знову", async () => {
    const { deal, stageId } = await accepted();
    await mutateDeal(deal.id, (current) => ({ ...current, stages: current.stages.map((stage) => (stage.id === stageId ? { ...stage, payRemindedAt: "2026-11-19T10:00:00.000Z", payReminders: 1 } : stage)) }), T0 - 100);
    const before = await stageOf(deal.id);
    ok(await claimDirectPayment({ userId: "fu-cust", dealId: deal.id, stageId, via: "bank", now: T0 }));
    expect(await stageOf(deal.id)).toMatchObject({ status: "claimed", paidVia: "bank", paidMark: { by: "customer", at: new Date(T0).toISOString() } });
    const done = await undo("fu-cust", { deal: deal.id, stageId }, END - 1);
    expect(done).toMatchObject({ side: "customer" });
    expect(await stageOf(deal.id)).toEqual(before);
    await bookPendingFees(END + 1);
    expect(await entries(deal.id)).toEqual([]);
    expect(await claim(deal.id, stageId, END + 5)).toMatchObject({ stages: [{ status: "claimed" }, { status: "pending" }] });
  });

  it("після строку, чужою стороною й сторонньою людиною скасувати не можна", async () => {
    const { deal, stageId } = await accepted();
    await claim(deal.id, stageId);
    expect(await undo("fu-perf", { deal: deal.id, stageId }, T0 + 1)).toMatch(/лише той, хто її поставив/);
    expect(await undo("fu-other", { deal: deal.id, stageId }, T0 + 1)).toBeNull();
    expect(await undo("fu-cust", { deal: deal.id, stageId }, END)).toMatch(/Час на скасування минув/);
    expect((await stageOf(deal.id)).status).toBe("claimed");
  });

  it("підтвердження виконавця закриває скасування й одразу записує комісію", async () => {
    const { deal, stageId } = await accepted();
    await claim(deal.id, stageId);
    expect(await entries(deal.id)).toEqual([]);
    const confirmed = await receive(deal.id, stageId, T0 + 1000);
    expect(confirmed.stages[0].feeBookedAt).toBe(new Date(T0 + 1000).toISOString());
    expect(await entries(deal.id)).toMatchObject([{ amount: 5000, round: 0, createdAt: T0 + 1000, userId: "fu-cust" }]);
    expect(await undo("fu-cust", { deal: deal.id, stageId }, T0 + 2000)).toMatch(/рушила далі/);
  });

  it("виконавець скасовує «Оплату отримано», але не після здачі етапу", async () => {
    const first = await accepted();
    await receive(first.deal.id, first.stageId);
    expect(await undo("fu-cust", { deal: first.deal.id, stageId: first.stageId }, T0 + 1)).toMatch(/лише той, хто/);
    expect(await undo("fu-perf", { deal: first.deal.id, stageId: first.stageId }, END - 1)).toMatchObject({ side: "performer" });
    const back = await stageOf(first.deal.id);
    expect(back.status).toBe("pending");
    expect(back).not.toHaveProperty("fundedAt");
    expect(back).not.toHaveProperty("paidMark");

    const second = await accepted();
    await receive(second.deal.id, second.stageId);
    ok(await deliverStage({ performerUserId: "fu-perf", dealId: second.deal.id, stageId: second.stageId, now: T0 + 1000 }));
    expect(await undo("fu-perf", { deal: second.deal.id, stageId: second.stageId }, T0 + 2000)).toMatch(/рушила далі/);
    // Здача виконавцем не згода замовника: до кінця строку боргу немає, а приймання роботи нараховує одразу.
    expect(await entries(second.deal.id)).toEqual([]);
    ok(await actOnDeal("fu-cust", second.deal.id, "release", second.stageId, T0 + 3000));
    expect(await entries(second.deal.id)).toHaveLength(1);
  });

  it("угода без комісії: позначок і скасування немає, борг не з'являється", async () => {
    const { deal, stageId } = await accepted("fu-plain");
    const claimed = ok(await actOnDeal("fu-plain", deal.id, "claim_paid", stageId, T0));
    expect(claimed.stages[0]).not.toHaveProperty("paidMark");
    expect(await undo("fu-plain", { deal: deal.id, stageId }, T0 + 1)).toMatch(/скасувати не можна/);
    await bookPendingFees(END + 1);
    expect(await entries(deal.id)).toEqual([]);
  });

  it("оплата, підтверджена блокчейном, нараховується одразу й не скасовується", async () => {
    const { deal, stageId } = await accepted();
    const proven = ok(await claimDirectPayment({ userId: "fu-cust", dealId: deal.id, stageId, via: "wallet", proven: true, now: T0 }));
    expect(proven.stages[0]).not.toHaveProperty("paidMark");
    expect(await entries(deal.id)).toHaveLength(1);
    expect(await undo("fu-cust", { deal: deal.id, stageId }, T0 + 1)).toMatch(/скасувати не можна/);
  });

  it("гонка: скасування й підтвердження прочитали ту саму ревізію, перемагає той, хто записав першим", async () => {
    for (const winner of ["confirm", "undo"] as const) {
      const { deal, stageId } = await accepted();
      await claim(deal.id, stageId);
      const confirm = () => actAsPerformer("fu-perf", deal.id, "confirm_paid", stageId, T0 + 1000);
      const cancel = () => undo("fu-cust", { deal: deal.id, stageId }, T0 + 1000);
      const held = holdFirstWrite(ctx.db, 'update "deals"');
      // Перша дія прочитала угоду й чекає на запис, друга тим часом проходить цілком.
      const loser = winner === "confirm" ? cancel() : confirm();
      await held.reached;
      const won = await (winner === "confirm" ? confirm() : cancel());
      held.release();
      expect(typeof won).not.toBe("string");
      expect(await loser).toBe(DEAL_CONFLICT);
      expect((await stageOf(deal.id)).status).toBe(winner === "confirm" ? "funded" : "pending");
      expect(await entries(deal.id)).toHaveLength(winner === "confirm" ? 1 : 0);
    }
  });
});

describe("запис комісії", () => {
  it("tick записує після строку рівно раз; до строку нічого", async () => {
    const { deal, stageId } = await accepted();
    await claim(deal.id, stageId);
    await bookPendingFees(END - 1);
    expect(await entries(deal.id)).toEqual([]);
    expect((await bookPendingFees(END)).booked).toBeGreaterThan(0);
    await bookPendingFees(END + 1);
    expect(await entries(deal.id)).toMatchObject([{ createdAt: END }]);
    expect((await stageOf(deal.id)).feeBookedAt).toBe(new Date(END).toISOString());
  });

  it("запис, що впав під час дії з угодою, не ламає дію й наздоганяється tick (P1)", async () => {
    const { deal, stageId } = await accepted();
    await claim(deal.id, stageId);
    await ctx.db.prepare("create trigger fee_fail before insert on fee_entries begin select raise(abort, 'boom'); end").run();
    const confirmed = await receive(deal.id, stageId, T0 + 1000);
    await ctx.db.prepare("drop trigger fee_fail").run();
    expect(confirmed.stages[0].status).toBe("funded");
    expect(confirmed.stages[0]).not.toHaveProperty("feeBookedAt");
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ event: "fee_accrual_failed" }));
    expect(await entries(deal.id)).toEqual([]);
    await bookPendingFees(T0 + 2000);
    expect(await entries(deal.id)).toHaveLength(1);
  });

  it("позначка з наявним записом, але без нових полів, не нараховується вдруге й отримує час запису", async () => {
    const { deal, stageId } = await accepted();
    const old: Deal = { ...deal, stages: deal.stages.map((stage) => (stage.id === stageId ? { ...stage, status: "claimed", claimedAt: new Date(T0).toISOString() } : stage)) };
    await getDb().update(deals).set({ data: JSON.stringify(old) }).where(eq(deals.id, deal.id));
    await getDb().insert(feeEntries).values({ id: `fee_old_${counter}`, userId: "fu-cust", kind: "accrual", amount: 5000, dealId: deal.id, stageId, rateBp: 500, baseAmount: 100_000, createdBy: "system", createdAt: T0 });
    await bookPendingFees(END + 1);
    expect(await entries(deal.id)).toHaveLength(1);
    expect((await stageOf(deal.id)).feeBookedAt).toBe(new Date(T0).toISOString());
  });

  it("запис за застарілою ревізією не відбувається: скасування, що випередило tick, лишає журнал порожнім", async () => {
    const { deal, stageId } = await accepted();
    await claim(deal.id, stageId);
    const held = holdFirstWrite(ctx.db, 'insert into "fee_entries"');
    const booking = bookPendingFees(END);
    await held.reached;
    await getDb().update(deals).set({ updatedAt: END + 10_000, data: JSON.stringify(deal) }).where(eq(deals.id, deal.id));
    held.release();
    await booking;
    expect(await entries(deal.id)).toEqual([]);
  });
});

describe("POST /api/deals/:id/fee-mark undo", () => {
  const send = (dealId: string, body: unknown) => FEE_MARK(jsonRequest("POST", body), ctxOf({ id: dealId }));

  it("без входу 401, сторонньому 404, відмова 409, успіх повертає угоду й сповіщає другу сторону", async () => {
    const { deal, stageId } = await accepted();
    await claim(deal.id, stageId, Date.now());
    expect((await send(deal.id, { action: "undo", stageId })).status).toBe(401);
    session.user = { id: "fu-other", email: "fu-other@example.com" };
    expect((await send(deal.id, { action: "undo", stageId })).status).toBe(404);
    session.user = { id: "fu-perf", email: "fu-perf@example.com" };
    expect((await send(deal.id, { action: "undo", stageId })).status).toBe(409);
    session.user = { id: "fu-cust", email: "fu-cust@example.com" };
    expect((await send(deal.id, { action: "щось", stageId })).status).toBe(400);
    const response = await send(deal.id, { action: "undo", stageId });
    expect(response.status).toBe(200);
    expect(((await response.json()) as { deal: Deal }).deal.stages[0].status).toBe("pending");
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith("fu-perf", expect.objectContaining({ html: expect.stringContaining("скасував позначку") }));
  });
});
