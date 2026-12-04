// Надійність разової оплати комісії: підтвердження тієї самої секунди, гонка вебхука зі звіркою, рахунок в обробці,
// фонова звірка й повернення платежу банком. D1 справжній (miniflare), банк підмінений на межі клієнта.

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as { id: string; email: string } | null }));
const bank = vi.hoisted(() => ({ create: vi.fn(), status: vi.fn(), remove: vi.fn(async () => ({})) }));
const log = vi.hoisted(() => vi.fn());
vi.mock("@/lib/server/auth", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/monobank/client", async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), createInvoice: bank.create, getFeeInvoiceStatus: bank.status, removeInvoice: bank.remove }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: log, logServerError: vi.fn(), serverEvent: vi.fn() }));

import { GET as FEES } from "@/app/api/fees/route";
import { POST as INVOICE } from "@/app/api/fees/invoice/route";
import { feeEntries, feeInvoices } from "@/db/schema";
import { dueDateFor } from "@/lib/fees/period";
import { MonobankError, type InvoiceStatusResponse } from "@/lib/monobank/client";
import { getDb } from "@/lib/server/db";
import { FEE_RECONCILE_LIMIT, FEE_RECONCILE_MAX_AGE_MS, FEE_RECONCILE_MIN_AGE_MS, reconcileFeeInvoices } from "@/lib/server/fee-reconcile";
import { applyFeeInvoiceStatus, applyFeeWebhookStatus, createFeeInvoice, feeAccount, getFeeInvoice } from "@/lib/server/fee-repo";
import { makeUser, useTestD1 } from "../helpers/d1";
import { jsonRequest } from "../helpers/route-fixtures";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const AMOUNT = 25_000;
/** Нарахування в IV кварталі 2026: строк 14 січня 2027. */
const ACCRUED_AT = Date.parse("2026-11-10T10:00:00Z");

beforeAll(async () => {
  process.env.MONOBANK_TOKEN = "test-token";
  ctx = await useTestD1();
});
afterAll(async () => {
  delete process.env.MONOBANK_TOKEN;
  await ctx.close();
});
beforeEach(() => {
  process.env.MONOBANK_TOKEN = "test-token";
  session.user = null;
  bank.create.mockReset();
  bank.status.mockReset();
  log.mockReset();
});

let counter = 0;
/** Нова людина з боргом `AMOUNT` у журналі. */
const debtor = async (): Promise<string> => {
  counter += 1;
  const userId = `fi-user-${counter}`;
  await makeUser(ctx.db, userId);
  await getDb().insert(feeEntries).values({ id: `fee_acc_${counter}`, userId, kind: "accrual", amount: AMOUNT, dealId: `deal-${counter}`, stageId: "s1", rateBp: 500, baseAmount: AMOUNT * 20, createdBy: "system", createdAt: ACCRUED_AT });
  return userId;
};
const open = async (userId: string, createdAt = ACCRUED_AT + 1000) => {
  counter += 1;
  return createFeeInvoice({ id: `fin_${counter}`, userId, amountKop: AMOUNT, invoiceId: `bank-${counter}` }, createdAt);
};
const status = (invoiceId: string, state: InvoiceStatusResponse["status"], modifiedDate: string): InvoiceStatusResponse => ({ invoiceId, status: state, amount: AMOUNT, modifiedDate });
const entriesOf = async (userId: string, kind: "payment" | "adjustment") => (await getDb().select().from(feeEntries).where(eq(feeEntries.userId, userId))).filter((entry) => entry.kind === kind);
const stateOf = async (invoice: { id: string; userId: string }) => (await getFeeInvoice(invoice.id, invoice.userId))?.status;

/**
 * Притримує запис статусу рахунку з цією `modifiedDate` між читанням рядка й оновленням (окремий запит чи batch).
 * Привʼязку D1 повертає `release`.
 */
const holdInvoiceWrite = (modifiedDate: string) => {
  const scope = globalThis as { __TEST_D1?: D1Database };
  let reach = () => {};
  let open = () => {};
  const reached = new Promise<void>((resolve) => (reach = resolve));
  const gate = new Promise<void>((resolve) => (open = resolve));
  const wait = async () => {
    reach();
    await gate;
  };
  type Held = D1PreparedStatement & { real?: D1PreparedStatement };
  const prepare = (query: string) => {
    const statement = ctx.db.prepare(query);
    if (!query.startsWith('update "fee_invoices"')) return statement;
    return {
      bind: (...params: unknown[]) => {
        const real = statement.bind(...params);
        if (!params.includes(modifiedDate)) return real;
        return { real, run: async () => (await wait(), real.run()) };
      },
    };
  };
  const batch = async (statements: Held[]) => {
    if (statements.some((item) => item.real)) await wait();
    return ctx.db.batch(statements.map((item) => item.real ?? item));
  };
  scope.__TEST_D1 = { prepare, batch } as unknown as D1Database;
  const release = () => {
    scope.__TEST_D1 = ctx.db;
    open();
  };
  return { reached, release };
};

const T1 = "2026-11-20T10:00:00Z";
const T2 = "2026-11-20T10:00:10Z";
const T3 = "2026-11-21T10:00:00Z";

describe("A. підтвердження оплати комісії", () => {
  it("success тієї самої секунди, що й processing, зараховується один раз, зокрема двома паралельними подіями", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    await applyFeeInvoiceStatus(status(invoice.invoiceId, "processing", T1));
    // Чужа сума тієї самої секунди нічого не міняє.
    expect(await applyFeeInvoiceStatus({ ...status(invoice.invoiceId, "success", T1), amount: AMOUNT - 1 })).toMatchObject({ credited: false });
    expect(await stateOf(invoice)).toBe("processing");

    const success = status(invoice.invoiceId, "success", T1);
    const results = await Promise.all([applyFeeInvoiceStatus(success), applyFeeInvoiceStatus(success)]);
    expect(results.filter((result) => result?.credited)).toHaveLength(1);
    expect(await entriesOf(userId, "payment")).toHaveLength(1);
    expect((await feeAccount(userId)).balanceKop).toBe(0);
  });

  it("success після hold тієї самої секунди теж зараховується", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    await applyFeeInvoiceStatus(status(invoice.invoiceId, "hold", T1));
    expect(await applyFeeInvoiceStatus(status(invoice.invoiceId, "success", T1))).toMatchObject({ credited: true, amountKop: AMOUNT });
  });

  it("пізніший processing тієї самої секунди не скасовує success", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    await applyFeeInvoiceStatus(status(invoice.invoiceId, "processing", T1));
    await applyFeeInvoiceStatus(status(invoice.invoiceId, "success", T1));
    await applyFeeInvoiceStatus(status(invoice.invoiceId, "processing", T1));
    expect(await stateOf(invoice)).toBe("success");
    expect((await feeAccount(userId)).balanceKop).toBe(0);
  });

  it("гонка: старіший processing, прочитаний до запису success, не перезаписує його", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    const stale = holdInvoiceWrite(T1);
    const processing = applyFeeInvoiceStatus(status(invoice.invoiceId, "processing", T1));
    // Старіша подія вже прочитала рядок і чекає перед записом.
    await stale.reached;
    await applyFeeInvoiceStatus(status(invoice.invoiceId, "success", T2));
    stale.release();
    await processing;
    expect(await stateOf(invoice)).toBe("success");
    expect(await entriesOf(userId, "payment")).toHaveLength(1);
  });

  it("гонка: старіший success після новішого reversed не пише оплату", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    const stale = holdInvoiceWrite(T2);
    const success = applyFeeInvoiceStatus(status(invoice.invoiceId, "success", T2));
    await stale.reached;
    await applyFeeInvoiceStatus(status(invoice.invoiceId, "reversed", T3));
    stale.release();
    expect(await success).toMatchObject({ credited: false });
    expect(await stateOf(invoice)).toBe("reversed");
    expect(await entriesOf(userId, "payment")).toHaveLength(0);
    expect((await feeAccount(userId)).balanceKop).toBe(AMOUNT);
  });
});

describe("D. повернення платежу банком", () => {
  const paid = async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    await applyFeeInvoiceStatus(status(invoice.invoiceId, "success", T1), Date.parse(T1));
    return { userId, invoice };
  };

  it("reversed повертає борг коригуванням один раз і не чіпає історію", async () => {
    const { userId, invoice } = await paid();
    const reversed = { ...status(invoice.invoiceId, "reversed", T3), finalAmount: 0 };
    const results = await Promise.all([applyFeeInvoiceStatus(reversed, Date.parse(T3)), applyFeeInvoiceStatus(reversed, Date.parse(T3))]);
    expect(results.every((result) => result?.credited === false)).toBe(true);
    await applyFeeInvoiceStatus({ ...reversed, modifiedDate: "2026-11-22T10:00:00Z" }, Date.parse("2026-11-22T10:00:00Z"));

    expect(await entriesOf(userId, "adjustment")).toMatchObject([{ id: `fee_rev_${invoice.invoiceId}`, amount: AMOUNT, invoiceId: invoice.invoiceId, note: "Банк повернув оплату", createdBy: "system" }]);
    expect(await entriesOf(userId, "payment")).toHaveLength(1);
    expect((await feeAccount(userId)).balanceKop).toBe(AMOUNT);
    expect(await stateOf(invoice)).toBe("reversed");
  });

  it("строк боргу після повернення той, що був до оплати, а не за кварталом повернення", async () => {
    const { userId, invoice } = await paid();
    expect((await feeAccount(userId)).dueAt).toBeNull();
    const nextQuarter = "2027-02-02T10:00:00Z";
    await applyFeeInvoiceStatus(status(invoice.invoiceId, "reversed", nextQuarter), Date.parse(nextQuarter));
    expect((await feeAccount(userId)).dueAt).toBe(dueDateFor(ACCRUED_AT));
  });

  it("reversed незарахованого рахунку чи застаріла подія боргу не додають", async () => {
    const never = await debtor();
    const unpaid = await open(never);
    await applyFeeInvoiceStatus(status(unpaid.invoiceId, "reversed", T3));
    expect(await entriesOf(never, "adjustment")).toHaveLength(0);

    const { userId, invoice } = await paid();
    await applyFeeInvoiceStatus(status(invoice.invoiceId, "reversed", "2026-11-19T10:00:00Z"));
    expect(await entriesOf(userId, "adjustment")).toHaveLength(0);
    expect(await stateOf(invoice)).toBe("success");
  });

  it("reversed із ненульовою finalAmount журнал не міняє, а пише в журнал подій для ручного розбору", async () => {
    const { userId, invoice } = await paid();
    await applyFeeInvoiceStatus({ ...status(invoice.invoiceId, "reversed", T3), finalAmount: 10_000 });
    expect(await entriesOf(userId, "adjustment")).toHaveLength(0);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ level: "error", event: "fee_partial_reversal" }));
  });
});

describe("B. рахунок в обробці", () => {
  const asUser = (userId: string) => {
    session.user = { id: userId, email: `${userId}@example.com` };
  };
  const overview = async () => (await FEES()).json() as Promise<{ pendingInvoice: { id: string; amountKop: number } | null }>;
  const pay = () => INVOICE(jsonRequest("POST", {}, "https://findlyfy.test/api/fees/invoice"));

  it("GET /api/fees віддає власнику останній рахунок в processing чи hold, а created ні", async () => {
    const userId = await debtor();
    const other = await debtor();
    const older = await open(userId, ACCRUED_AT + 1000);
    const newer = await open(userId, ACCRUED_AT + 2000);
    await open(userId, ACCRUED_AT + 3000); // лише created: людина відкрила сторінку банку й пішла
    asUser(userId);
    expect((await overview()).pendingInvoice).toBeNull();

    await applyFeeInvoiceStatus(status(older.invoiceId, "processing", T1));
    expect((await overview()).pendingInvoice).toEqual({ id: older.id, amountKop: AMOUNT });
    await applyFeeInvoiceStatus(status(newer.invoiceId, "hold", T1));
    expect((await overview()).pendingInvoice).toEqual({ id: newer.id, amountKop: AMOUNT });

    asUser(other);
    expect((await overview()).pendingInvoice).toBeNull();
  });

  it("POST /api/fees/invoice не створює другий рахунок, поки перший в обробці; після відмови банку знову можна", async () => {
    const userId = await debtor();
    asUser(userId);
    const first = await open(userId);
    bank.create.mockResolvedValue({ invoiceId: "bank-second", pageUrl: "https://pay.example/second" });
    await applyFeeInvoiceStatus(status(first.invoiceId, "processing", T1));
    bank.status.mockResolvedValue(status(first.invoiceId, "processing", T1));
    const refused = await pay();
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: "fee_invoice_pending" });
    expect(bank.create).not.toHaveBeenCalled();

    await applyFeeInvoiceStatus(status(first.invoiceId, "failure", T2));
    expect((await pay()).status).toBe(201);
  });

  it("рахунок лише created оплаті не заважає: його скасовано в банку", async () => {
    const userId = await debtor();
    asUser(userId);
    const old = await open(userId);
    bank.status.mockResolvedValue(status(old.invoiceId, "created", T1));
    bank.create.mockResolvedValue({ invoiceId: "bank-after-created", pageUrl: "https://pay.example/again" });
    expect((await pay()).status).toBe(201);
  });
});

describe("C. фонова звірка рахунків комісії", () => {
  // Свої дати в кожному тесті: рахунки решти тестів і сусідніх кроків лишаються за вікном.
  const clear = () => getDb().delete(feeInvoices);

  it("звіряє незавершені у вікні, пропускає свіжі, старі й фінальні", async () => {
    await clear();
    const now = Date.parse("2027-05-10T10:00:00Z");
    const userId = await debtor();
    const due = await open(userId, now - FEE_RECONCILE_MIN_AGE_MS - 1000);
    const processing = await open(await debtor(), now - 30 * 60 * 60_000);
    await open(await debtor(), now - 10_000); // свіжий
    await open(await debtor(), now - FEE_RECONCILE_MAX_AGE_MS - 1000); // старий, так і не оплачений
    const finished = await open(await debtor(), now - 60 * 60_000);
    await applyFeeInvoiceStatus(status(finished.invoiceId, "expired", T1));
    await applyFeeInvoiceStatus(status(processing.invoiceId, "processing", T1));
    bank.status.mockImplementation(async (invoiceId: string) => status(invoiceId, "success", T2));

    expect(await reconcileFeeInvoices(now)).toEqual({ checked: 2, credited: 2, errors: 0 });
    expect(bank.status.mock.calls.map(([invoiceId]) => invoiceId).sort()).toEqual([due.invoiceId, processing.invoiceId].sort());
    expect((await feeAccount(userId)).balanceKop).toBe(0);
    // Повторний прохід: зараховані вже фінальні, банк не питаємо.
    bank.status.mockClear();
    expect(await reconcileFeeInvoices(now)).toEqual({ checked: 0, credited: 0, errors: 0 });
    expect(bank.status).not.toHaveBeenCalled();
  });

  it("прохід обмежений, а рахунки в обробці йдуть першими", async () => {
    await clear();
    const now = Date.parse("2027-06-10T10:00:00Z");
    const userId = await debtor();
    for (let index = 0; index < FEE_RECONCILE_LIMIT + 3; index += 1) await open(userId, now - 60 * 60_000);
    const processing = await open(userId, now - 2 * 60 * 60_000);
    await applyFeeInvoiceStatus(status(processing.invoiceId, "processing", T1));
    bank.status.mockImplementation(async (invoiceId: string) => status(invoiceId, "created", T1));

    expect(await reconcileFeeInvoices(now)).toMatchObject({ checked: FEE_RECONCILE_LIMIT });
    expect(bank.status).toHaveBeenCalledTimes(FEE_RECONCILE_LIMIT);
    expect(bank.status.mock.calls[0][0]).toBe(processing.invoiceId);
  });

  it("збій банку по одному рахунку пишеться лише з id і не зупиняє решту", async () => {
    await clear();
    const now = Date.parse("2027-07-10T10:00:00Z");
    const broken = await open(await debtor(), now - 60 * 60_000);
    const fine = await open(await debtor(), now - 60 * 60_000);
    bank.status.mockImplementation(async (invoiceId: string) => {
      if (invoiceId === broken.invoiceId) throw new MonobankError(`секретний текст ${broken.invoiceId}`, 500, "raw_provider_code");
      return status(invoiceId, "success", T2);
    });

    expect(await reconcileFeeInvoices(now)).toEqual({ checked: 2, credited: 1, errors: 1 });
    expect(await stateOf(fine)).toBe("success");
    expect(log).toHaveBeenCalledWith({ level: "error", event: "fee_reconcile_failed", message: "Не вдалося виконати платіжну операцію", userId: broken.userId, detail: { operationId: broken.id, status: 500, code: "bank_http" } });
    const diagnostic = JSON.stringify(log.mock.calls);
    expect(diagnostic).not.toContain("секретний текст");
    expect(diagnostic).not.toContain(broken.invoiceId);
    expect(diagnostic).not.toContain("raw_provider_code");
  });

  it("збій запису з вебхука має локальний рахунок і власника без тексту драйвера", async () => {
    const invoice = await open(await debtor());
    const secret = `private data for ${invoice.invoiceId}`;
    await ctx.db.prepare(`create trigger reject_fee_update before update on fee_invoices begin select raise(abort, '${secret}'); end`).run();
    try {
      await expect(applyFeeWebhookStatus(status(invoice.invoiceId, "success", T2))).rejects.toThrow("Не вдалося обробити вебхук комісії");
      expect(await stateOf(invoice)).toBe("created");
      expect(log).toHaveBeenCalledWith(expect.objectContaining({
        event: "fee_webhook_failed", userId: invoice.userId, detail: { operationId: invoice.id, status: null, code: null },
      }));
      expect(JSON.stringify(log.mock.calls)).not.toContain(secret);
      expect(JSON.stringify(log.mock.calls)).not.toContain(invoice.invoiceId);
    } finally {
      await ctx.db.prepare("drop trigger reject_fee_update").run();
    }
  });

  it("без MONOBANK_TOKEN нічого не робить і не пише в журнал", async () => {
    await clear();
    const now = Date.parse("2027-08-10T10:00:00Z");
    await open(await debtor(), now - 60 * 60_000);
    delete process.env.MONOBANK_TOKEN;
    expect(await reconcileFeeInvoices(now)).toEqual({ checked: 0, credited: 0, errors: 0 });
    expect(bank.status).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});
