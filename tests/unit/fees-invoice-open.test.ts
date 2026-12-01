// Один платіжний рахунок комісії на людину: перед новим питаємо банк про незавершені, закриваємо неоплачені,
// зайві не лишаємо й людину назавжди не замикаємо. D1 справжній (miniflare), банк підмінений на межі клієнта.

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as { id: string; email: string } | null }));
const bank = vi.hoisted(() => ({ create: vi.fn(), status: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/server/auth", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/monobank/client", async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), createInvoice: bank.create, getFeeInvoiceStatus: bank.status, removeInvoice: bank.remove }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { GET as CHECK } from "@/app/api/fees/invoices/[id]/route";
import { POST as INVOICE } from "@/app/api/fees/invoice/route";
import { feeEntries, feeInvoices } from "@/db/schema";
import { MonobankError, type InvoiceStatusResponse } from "@/lib/monobank/client";
import { getDb } from "@/lib/server/db";
import { FEE_RECONCILE_MAX_AGE_MS, reconcileFeeInvoices } from "@/lib/server/fee-reconcile";
import { applyFeeInvoiceStatus, createFeeInvoice, feeAccount } from "@/lib/server/fee-repo";
import { makeUser, useTestD1 } from "../helpers/d1";
import { ctxOf, jsonRequest } from "../helpers/route-fixtures";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const AMOUNT = 25_000;
const T1 = "2026-11-20T10:00:00Z";
const T2 = "2026-11-20T10:00:10Z";

beforeAll(async () => {
  ctx = await useTestD1();
});
afterAll(async () => {
  delete process.env.MONOBANK_TOKEN;
  await ctx.close();
});

let counter = 0;
/** Відповіді банку про статус за id рахунку; невідомий рахунок це помилка тесту. */
let states: Map<string, InvoiceStatusResponse | Error>;

beforeEach(() => {
  process.env.MONOBANK_TOKEN = "test-token";
  delete process.env.SITE_URL;
  session.user = null;
  states = new Map();
  bank.create.mockReset();
  bank.create.mockImplementation(async () => {
    counter += 1;
    return { invoiceId: `new-${counter}`, pageUrl: `https://pay.example/${counter}` };
  });
  bank.status.mockReset();
  bank.status.mockImplementation(async (invoiceId: string) => {
    const state = states.get(invoiceId);
    if (state instanceof Error) throw state;
    return state ?? answer(invoiceId, "created");
  });
  bank.remove.mockReset();
  bank.remove.mockResolvedValue({});
});

const answer = (invoiceId: string, status: InvoiceStatusResponse["status"], modifiedDate = T1): InvoiceStatusResponse => ({ invoiceId, status, amount: AMOUNT, modifiedDate });

/** Нова людина з боргом `AMOUNT`, увійшла. */
const debtor = async (): Promise<string> => {
  counter += 1;
  const userId = `fo-user-${counter}`;
  await makeUser(ctx.db, userId);
  await getDb().insert(feeEntries).values({ id: `fee_open_${counter}`, userId, kind: "accrual", amount: AMOUNT, dealId: `deal-open-${counter}`, stageId: "s1", rateBp: 500, baseAmount: AMOUNT * 20, createdBy: "system", createdAt: Date.now() - 60_000 });
  session.user = { id: userId, email: `${userId}@example.com` };
  return userId;
};
/** Ще одне нарахування на `AMOUNT`: борг лишається й після оплати одного рахунку. */
const addDebt = async (userId: string) => {
  counter += 1;
  await getDb().insert(feeEntries).values({ id: `fee_more_${counter}`, userId, kind: "accrual", amount: AMOUNT, dealId: `deal-more-${counter}`, stageId: "s1", rateBp: 500, baseAmount: AMOUNT * 20, createdBy: "system", createdAt: Date.now() - 60_000 });
};
const open = async (userId: string, age = 60_000) => {
  counter += 1;
  return createFeeInvoice({ id: `fin_open_${counter}`, userId, amountKop: AMOUNT, invoiceId: `old-${counter}` }, Date.now() - age);
};
const STALE = FEE_RECONCILE_MAX_AGE_MS + 60_000;
const pay = (url = "https://findlyfy.test/api/fees/invoice") => INVOICE(jsonRequest("POST", {}, url));
const rowsOf = (userId: string) => getDb().select().from(feeInvoices).where(eq(feeInvoices.userId, userId));
const statusOf = async (userId: string, id: string) => (await rowsOf(userId)).find((row) => row.id === id)?.status;
const unfinished = async (userId: string) => (await rowsOf(userId)).filter((row) => ["created", "processing", "hold"].includes(row.status));
const notFound = () => new MonobankError("Monobank → 404", 404, null);

describe("A. перед новим рахунком розбираємо незавершені", () => {
  it("дві вкладки по черзі: старий неоплачений рахунок скасовано в банку, платіжний лишається один", async () => {
    const userId = await debtor();
    expect((await pay()).status).toBe(201);
    const [first] = await rowsOf(userId);
    expect((await pay()).status).toBe(201);
    expect(bank.remove).toHaveBeenCalledWith(first.invoiceId);
    expect(await statusOf(userId, first.id)).toBe("expired");
    expect(await unfinished(userId)).toHaveLength(1);
  });

  it("success після нашого скасування все одно зараховується", async () => {
    const userId = await debtor();
    const old = await open(userId);
    await pay();
    expect(await applyFeeInvoiceStatus(answer(old.invoiceId, "success", T2))).toMatchObject({ credited: true });
    expect((await feeAccount(userId)).balanceKop).toBe(0);
  });

  it("вебхук не дійшов, а банк каже success: зараховуємо й нового рахунку немає", async () => {
    const userId = await debtor();
    const old = await open(userId);
    states.set(old.invoiceId, answer(old.invoiceId, "success"));
    const response = await pay();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "fee_already_paid" });
    expect((await feeAccount(userId)).balanceKop).toBe(0);
    expect(bank.create).not.toHaveBeenCalled();
    expect(bank.remove).not.toHaveBeenCalled();
  });

  it("старий рахунок оплачено, а борг лишився: 409 fee_already_paid, нового рахунку немає; далі можна платити решту", async () => {
    const userId = await debtor();
    await addDebt(userId);
    const old = await open(userId);
    states.set(old.invoiceId, answer(old.invoiceId, "success"));
    const response = await pay();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "fee_already_paid", detail: expect.stringContaining("зараховано") });
    expect((await feeAccount(userId)).balanceKop).toBe(AMOUNT);
    expect(bank.create).not.toHaveBeenCalled();
    expect((await pay()).status).toBe(201);
  });

  it.each([
    ["скасування не вдалося", () => Promise.reject(new MonobankError("Monobank → 400", 400, null))],
    ["скасування пройшло", () => Promise.resolve({})],
  ])("вебхук зарахував рахунок, поки ми його закривали (%s): 409 fee_already_paid", async (_name, removal) => {
    const userId = await debtor();
    await addDebt(userId);
    const old = await open(userId);
    bank.remove.mockImplementation(async () => {
      states.set(old.invoiceId, answer(old.invoiceId, "success", T2));
      await applyFeeInvoiceStatus(answer(old.invoiceId, "success", T2));
      return removal();
    });
    const response = await pay();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "fee_already_paid" });
    expect(bank.create).not.toHaveBeenCalled();
  });

  it("вебхук зарахував уже закритий рахунок, поки розбирали наступний: 409 fee_already_paid", async () => {
    const userId = await debtor();
    await addDebt(userId);
    const first = await open(userId, 120_000);
    const second = await open(userId);
    bank.remove.mockImplementation(async (invoiceId: string) => {
      if (invoiceId === second.invoiceId) await applyFeeInvoiceStatus(answer(first.invoiceId, "success", T2));
      return {};
    });
    const response = await pay();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "fee_already_paid" });
    expect(bank.create).not.toHaveBeenCalled();
  });

  it("success з чужою сумою не зараховано, тож і не називаємо оплаченим", async () => {
    const userId = await debtor();
    const old = await open(userId);
    states.set(old.invoiceId, { ...answer(old.invoiceId, "success"), amount: AMOUNT - 1 });
    expect((await pay()).status).toBe(201);
    expect((await feeAccount(userId)).balanceKop).toBe(AMOUNT);
  });

  it("банк уже обробляє рахунок, який у нас ще created: 409, нічого не чіпаємо", async () => {
    const userId = await debtor();
    const old = await open(userId);
    states.set(old.invoiceId, answer(old.invoiceId, "processing"));
    const response = await pay();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "fee_invoice_pending" });
    expect(bank.create).not.toHaveBeenCalled();
    expect(bank.remove).not.toHaveBeenCalled();
  });

  it.each([
    ["помилка банку", new MonobankError("Monobank → 500", 500, null)],
    ["немає зв'язку", new TypeError("fetch failed")],
    ["404 про свіжий рахунок", notFound()],
  ])("%s: 502, нового рахунку немає; коли банк ожив, оплата доступна", async (_name, error) => {
    const userId = await debtor();
    const old = await open(userId);
    states.set(old.invoiceId, error);
    expect((await pay()).status).toBe(502);
    expect(bank.create).not.toHaveBeenCalled();
    expect(await statusOf(userId, old.id)).toBe("created");
    states.delete(old.invoiceId);
    expect((await pay()).status).toBe(201);
  });

  it("скасувати не вдалося, бо людина саме платить: 409", async () => {
    const userId = await debtor();
    const old = await open(userId);
    bank.remove.mockImplementation(async () => {
      states.set(old.invoiceId, answer(old.invoiceId, "processing", T2));
      throw new MonobankError("Monobank → 400", 400, null);
    });
    expect((await pay()).status).toBe(409);
    expect(bank.create).not.toHaveBeenCalled();
  });

  it("скасувати свіжий рахунок не вдалося: 502 і другого рахунку немає", async () => {
    const userId = await debtor();
    const old = await open(userId);
    bank.remove.mockRejectedValue(new MonobankError("Monobank → 500", 500, null));
    expect((await pay()).status).toBe(502);
    expect(bank.create).not.toHaveBeenCalled();
    expect(await statusOf(userId, old.id)).toBe("created");
  });

  it.each([
    ["скасувати не вдається", () => bank.remove.mockRejectedValue(new MonobankError("Monobank → 400", 400, null))],
    ["банк його вже не знає", () => bank.status.mockRejectedValueOnce(notFound())],
  ])("рахунок, старший за строк життя, не замикає оплату назавжди: %s", async (_name, arrange) => {
    const userId = await debtor();
    const old = await open(userId, STALE);
    arrange();
    expect((await pay()).status).toBe(201);
    expect(await statusOf(userId, old.id)).toBe("expired");
    expect(await unfinished(userId)).toHaveLength(1);
  });

  it.each(["expired", "failure"] as const)("старий processing: банк каже %s тієї самої секунди, замок знімається", async (final) => {
    const userId = await debtor();
    const old = await open(userId, STALE);
    await applyFeeInvoiceStatus(answer(old.invoiceId, "processing", T1));
    states.set(old.invoiceId, answer(old.invoiceId, final, T1));
    expect((await pay()).status).toBe(201);
    expect(await statusOf(userId, old.id)).toBe(final);
  });

  it("старий processing, а банк досі обробляє: 409, як і раніше", async () => {
    const userId = await debtor();
    const old = await open(userId, STALE);
    await applyFeeInvoiceStatus(answer(old.invoiceId, "processing", T1));
    states.set(old.invoiceId, answer(old.invoiceId, "processing", T1));
    expect((await pay()).status).toBe(409);
  });

  it("дві вкладки одночасно: рахунок створюється один, друга отримує 409", async () => {
    const userId = await debtor();
    const results = await Promise.all([pay(), pay()]);
    expect(results.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(bank.create).toHaveBeenCalledTimes(1);
    expect(await unfinished(userId)).toHaveLength(1);
    // Замок знято: наступна спроба знову проходить.
    expect((await pay()).status).toBe(201);
  });

  it("банк не відповів на створення (мережа): 502, наступна спроба проходить", async () => {
    await debtor();
    bank.create.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await pay()).status).toBe(502);
    expect((await pay()).status).toBe(201);
  });

  it("без токена з незавершеним рахунком: 503, банк не питаємо", async () => {
    const userId = await debtor();
    await open(userId);
    delete process.env.MONOBANK_TOKEN;
    expect((await pay()).status).toBe(503);
    expect(bank.status).not.toHaveBeenCalled();
  });

  it("«Перевірити статус» старого рахунку, якого банк не знає, знімає замок", async () => {
    const userId = await debtor();
    const old = await open(userId, STALE);
    await applyFeeInvoiceStatus(answer(old.invoiceId, "processing", T1));
    states.set(old.invoiceId, notFound());
    const response = await CHECK(new Request("https://findlyfy.test/x"), ctxOf({ id: old.id }));
    expect(await response.json()).toMatchObject({ status: "expired", balanceKop: AMOUNT });
  });

  it("«Перевірити статус» без зв'язку з банком віддає збережений статус, а не 500", async () => {
    const userId = await debtor();
    const old = await open(userId);
    states.set(old.invoiceId, new TypeError("fetch failed"));
    const response = await CHECK(new Request("https://findlyfy.test/x"), ctxOf({ id: old.id }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "created" });
  });

  it("фонова звірка перепитує й старий рахунок в обробці, а старий created ні", async () => {
    await getDb().delete(feeInvoices);
    const userId = await debtor();
    const processing = await open(userId, STALE);
    await applyFeeInvoiceStatus(answer(processing.invoiceId, "processing", T1));
    await open(userId, STALE);
    states.set(processing.invoiceId, answer(processing.invoiceId, "failure", T1));
    expect(await reconcileFeeInvoices()).toMatchObject({ checked: 1, errors: 0 });
    expect(await statusOf(userId, processing.id)).toBe("failure");
  });
});

describe("D. адреси рахунку", () => {
  it("беруться з SITE_URL, коли він заданий", async () => {
    await debtor();
    process.env.SITE_URL = "https://findlyfy.example/";
    await pay("https://other-host.test/api/fees/invoice");
    expect(bank.create).toHaveBeenCalledWith(expect.objectContaining({ webHookUrl: "https://findlyfy.example/api/monobank/webhook", redirectUrl: expect.stringMatching(/^https:\/\/findlyfy\.example\/\?fees=paid&invoice=fin_/) }));
    delete process.env.SITE_URL;
  });

  it("без SITE_URL з адреси запиту", async () => {
    await debtor();
    await pay("https://other-host.test/api/fees/invoice");
    expect(bank.create).toHaveBeenCalledWith(expect.objectContaining({ webHookUrl: "https://other-host.test/api/monobank/webhook", redirectUrl: expect.stringMatching(/^https:\/\/other-host\.test\/\?fees=paid/) }));
  });
});
