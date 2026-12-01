// Незвичайні відповіді банку в потоці комісії: статус без `modifiedDate` і запит, що завис. Клієнт банку справжній,
// підмінено лише fetch; D1 справжній (miniflare).

import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as { id: string; email: string } | null }));
vi.mock("@/lib/server/auth", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { GET as CHECK } from "@/app/api/fees/invoices/[id]/route";
import { POST as INVOICE } from "@/app/api/fees/invoice/route";
import { feeEntries, feeInvoices } from "@/db/schema";
import { FEE_BANK_TIMEOUT_MS, type InvoiceStatus, type InvoiceStatusResponse } from "@/lib/monobank/client";
import { getDb } from "@/lib/server/db";
import { FEE_RECONCILE_MIN_AGE_MS, reconcileFeeInvoices } from "@/lib/server/fee-reconcile";
import { applyFeeInvoiceStatus, createFeeInvoice, expireFeeInvoice, feeAccount, UNFINISHED_STATUSES } from "@/lib/server/fee-repo";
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

type Path = "status" | "remove" | "create";
/** Тіло відповіді банку про статус за id рахунку; без запису банк каже `created` без дати. */
let answers: Map<string, Record<string, unknown>>;
/** Запити, на які банк не відповідає, доки їх не обірве сигнал. */
let hung: Set<Path>;
let calls: Path[];

const bankFetch = async (input: string, init: RequestInit): Promise<Response> => {
  const url = new URL(input);
  const path = url.pathname.split("/").at(-1) as Path;
  calls.push(path);
  if (hung.has(path)) {
    return new Promise((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
    });
  }
  if (path === "create") return Response.json({ invoiceId: `new-${crypto.randomUUID()}`, pageUrl: "https://pay.example/new" });
  if (path === "remove") return new Response("");
  const invoiceId = url.searchParams.get("invoiceId") ?? "";
  return Response.json(answers.get(invoiceId) ?? { invoiceId, status: "created", amount: AMOUNT });
};

beforeEach(() => {
  process.env.MONOBANK_TOKEN = "test-token";
  session.user = null;
  answers = new Map();
  hung = new Set();
  calls = [];
  vi.stubGlobal("fetch", vi.fn(bankFetch));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

let counter = 0;
const debtor = async (debt = AMOUNT): Promise<string> => {
  counter += 1;
  const userId = `fb-user-${counter}`;
  await makeUser(ctx.db, userId);
  await getDb().insert(feeEntries).values({ id: `fee_fb_${counter}`, userId, kind: "accrual", amount: debt, dealId: `deal-fb-${counter}`, stageId: "s1", rateBp: 500, baseAmount: debt * 20, createdBy: "system", createdAt: Date.now() - 60_000 });
  session.user = { id: userId, email: `${userId}@example.com` };
  return userId;
};
const open = async (userId: string, age = 60_000) => {
  counter += 1;
  return createFeeInvoice({ id: `fin_fb_${counter}`, userId, amountKop: AMOUNT, invoiceId: `fb-bank-${counter}` }, Date.now() - age);
};
type Invoice = Awaited<ReturnType<typeof open>>;

const dated = (invoice: Invoice, status: InvoiceStatus, modifiedDate = T1): InvoiceStatusResponse => ({ invoiceId: invoice.invoiceId, status, amount: AMOUNT, modifiedDate });
const undated = (invoice: Invoice, status: InvoiceStatus, extra: Record<string, unknown> = {}) => ({ invoiceId: invoice.invoiceId, status, amount: AMOUNT, ...extra });
/** Відповідь без дати так, як її застосовує звірка. */
const apply = (invoice: Invoice, status: InvoiceStatus, extra: Record<string, unknown> = {}) => applyFeeInvoiceStatus(undated(invoice, status, extra));
const rowOf = async (invoice: Invoice) => (await getDb().select().from(feeInvoices).where(eq(feeInvoices.id, invoice.id)))[0];
const entriesOf = async (userId: string, kind: "payment" | "adjustment") => (await getDb().select().from(feeEntries).where(eq(feeEntries.userId, userId))).filter((entry) => entry.kind === kind);
const balanceOf = async (userId: string) => (await feeAccount(userId)).balanceKop;
const check = async (invoice: Invoice) => (await CHECK(new Request("https://findlyfy.test/x"), ctxOf({ id: invoice.id }))).json();
const pay = () => INVOICE(jsonRequest("POST", {}, "https://findlyfy.test/api/fees/invoice"));

/** Доводить новий рахунок до потрібного нашого статусу. */
const inStatus = async (userId: string, status: InvoiceStatus) => {
  const invoice = await open(userId);
  if (status === "expired") await expireFeeInvoice(invoice.id, UNFINISHED_STATUSES);
  else if (status !== "created") await applyFeeInvoiceStatus(dated(invoice, status));
  return invoice;
};

describe("A. статус без modifiedDate", () => {
  it("«Перевірити статус» зараховує success без дати", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    answers.set(invoice.invoiceId, undated(invoice, "success"));
    expect(await check(invoice)).toEqual({ status: "success", balanceKop: 0 });
    expect(await entriesOf(userId, "payment")).toHaveLength(1);
    expect((await rowOf(invoice)).paidAt).not.toBeNull();
  });

  it("звірка tick теж", async () => {
    await getDb().delete(feeInvoices);
    const userId = await debtor();
    const invoice = await open(userId, FEE_RECONCILE_MIN_AGE_MS + 1000);
    answers.set(invoice.invoiceId, undated(invoice, "success"));
    expect(await reconcileFeeInvoices()).toEqual({ checked: 1, credited: 1, errors: 0 });
    expect(await balanceOf(userId)).toBe(0);
  });

  it("перевірка перед новим рахунком: оплачений зараховано, нового немає", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    answers.set(invoice.invoiceId, undated(invoice, "success"));
    const response = await pay();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "fee_already_paid" });
    expect(await balanceOf(userId)).toBe(0);
    expect(calls).toEqual(["status"]);
  });

  it("звичайна відповідь без дати не блокує нову оплату", async () => {
    const userId = await debtor();
    await open(userId);
    expect((await pay()).status).toBe(201);
    expect(calls).toEqual(["status", "remove", "create"]);
  });

  it.each(["created", "processing", "hold", "failure", "expired"] as const)("success зараховує рахунок зі статусом %s рівно раз, зокрема паралельно", async (from) => {
    const userId = await debtor();
    const invoice = await inStatus(userId, from);
    const results = await Promise.all([apply(invoice, "success"), apply(invoice, "success")]);
    results.push(await apply(invoice, "success"));
    expect(results.filter((result) => result?.credited)).toHaveLength(1);
    expect(await entriesOf(userId, "payment")).toHaveLength(1);
    expect(await balanceOf(userId)).toBe(0);
    expect((await rowOf(invoice)).status).toBe("success");
  });

  it("success з датою після success без дати вдруге не зараховує", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    expect(await apply(invoice, "success")).toMatchObject({ credited: true });
    expect(await applyFeeInvoiceStatus(dated(invoice, "success", T2))).toMatchObject({ credited: false });
    expect(await entriesOf(userId, "payment")).toHaveLength(1);
  });

  it("success з чужою сумою нічого не міняє", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    expect(await apply(invoice, "success", { amount: AMOUNT - 1 })).toMatchObject({ credited: false });
    expect(await rowOf(invoice)).toMatchObject({ status: "created", paidAt: null });
    expect(await entriesOf(userId, "payment")).toHaveLength(0);
  });

  it.each(["failure", "expired"] as const)("%s закриває лише незавершений рахунок", async (final) => {
    const userId = await debtor();
    for (const from of ["created", "processing", "hold"] as const) {
      const invoice = await inStatus(userId, from);
      await apply(invoice, final);
      expect((await rowOf(invoice)).status).toBe(final);
    }
    for (const from of ["success", "reversed", final === "failure" ? "expired" : "failure"] as const) {
      const invoice = await inStatus(userId, from);
      await apply(invoice, final);
      expect((await rowOf(invoice)).status).toBe(from);
    }
  });

  it.each(["processing", "hold"] as const)("%s переводить created в обробку: нового рахунку немає", async (next) => {
    const userId = await debtor();
    const invoice = await open(userId);
    answers.set(invoice.invoiceId, undated(invoice, next));
    const response = await pay();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "fee_invoice_pending" });
    expect((await rowOf(invoice)).status).toBe(next);
    expect(calls).toEqual(["status"]);
  });

  it.each([
    ["hold", "processing"],
    ["processing", "hold"],
    ["success", "processing"],
    ["failure", "hold"],
    ["expired", "processing"],
    ["reversed", "hold"],
    ["created", "created"],
    ["processing", "created"],
    ["expired", "created"],
  ] as const)("з %s відповідь %s нічого не міняє", async (from, answer) => {
    const userId = await debtor();
    const invoice = await inStatus(userId, from);
    const before = await rowOf(invoice);
    await apply(invoice, answer);
    expect(await rowOf(invoice)).toEqual(before);
  });

  it("reversed зарахованого рахунку повертає борг одним коригуванням, зокрема паралельно", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    await applyFeeInvoiceStatus(dated(invoice, "success"));
    await Promise.all([apply(invoice, "reversed"), apply(invoice, "reversed")]);
    await apply(invoice, "reversed");
    await applyFeeInvoiceStatus(dated(invoice, "reversed", T2));
    expect(await entriesOf(userId, "adjustment")).toHaveLength(1);
    expect(await balanceOf(userId)).toBe(AMOUNT);
    expect((await rowOf(invoice)).status).toBe("reversed");
  });

  it("reversed неоплаченого рахунку не пише коригування, а success без дати після нього не зараховує", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    await apply(invoice, "reversed");
    expect(await apply(invoice, "success")).toMatchObject({ credited: false });
    expect((await rowOf(invoice)).status).toBe("reversed");
    expect(await entriesOf(userId, "payment")).toHaveLength(0);
    expect(await entriesOf(userId, "adjustment")).toHaveLength(0);
  });

  it("reversed із залишком суми журнал не міняє", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    await apply(invoice, "success");
    await apply(invoice, "reversed", { finalAmount: 100 });
    expect(await entriesOf(userId, "adjustment")).toHaveLength(0);
    expect(await balanceOf(userId)).toBe(0);
  });

  it.each(["success", "failure", "expired", "reversed"] as const)("%s без дати не стирає збережену modifiedDate", async (next) => {
    const userId = await debtor();
    const invoice = await inStatus(userId, "processing");
    await apply(invoice, next);
    expect(await rowOf(invoice)).toMatchObject({ status: next, modifiedDate: T1 });
  });

  it.each(["created", "processing", "hold", "failure", "expired"] as const)("запізнілий %s з датою не відкочує success, записаний без дати", async (late) => {
    const userId = await debtor();
    const invoice = await open(userId);
    await apply(invoice, "success");
    await applyFeeInvoiceStatus(dated(invoice, late));
    expect((await rowOf(invoice)).status).toBe("success");
  });

  it("запізнілий success з датою не зараховує рахунок, повернутий відповіддю без дати", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    await apply(invoice, "reversed");
    expect(await applyFeeInvoiceStatus(dated(invoice, "success"))).toMatchObject({ credited: false });
    expect(await entriesOf(userId, "payment")).toHaveLength(0);
  });

  it("новіший success з датою не зараховує рахунок, що мав дату й був повернутий відповіддю без дати", async () => {
    const userId = await debtor();
    const invoice = await inStatus(userId, "processing");
    await apply(invoice, "reversed");
    expect(await applyFeeInvoiceStatus(dated(invoice, "success", T2))).toMatchObject({ credited: false });
    expect(await entriesOf(userId, "payment")).toHaveLength(0);
    expect((await rowOf(invoice)).status).toBe("reversed");
  });

  it.each(["created", "processing", "hold", "failure", "expired"] as const)("новіший %s з датою не відкочує success, що мав дату й прийшов без неї", async (late) => {
    const userId = await debtor();
    const invoice = await inStatus(userId, "processing");
    await apply(invoice, "success");
    await applyFeeInvoiceStatus(dated(invoice, late, T2));
    expect((await rowOf(invoice)).status).toBe("success");
  });

  it("reversed з датою після success без дати повертає борг", async () => {
    const userId = await debtor();
    const invoice = await open(userId);
    await apply(invoice, "success");
    await applyFeeInvoiceStatus(dated(invoice, "reversed", T2));
    expect(await balanceOf(userId)).toBe(AMOUNT);
  });
});

describe("C. банк не відповідає", () => {
  /** Справжні 15 секунд тест не чекає: перевіряє, що їх задано, і обриває запит одразу. */
  const shortTimeout = () => {
    const real = AbortSignal.timeout.bind(AbortSignal);
    return vi.spyOn(AbortSignal, "timeout").mockImplementation(() => real(10));
  };

  it.each(["status", "remove", "create"] as const)("завис запит %s: 502, другого рахунку немає, замок знято", async (path) => {
    const timeout = shortTimeout();
    const userId = await debtor();
    await open(userId);
    hung.add(path);
    expect((await pay()).status).toBe(502);
    expect(timeout).toHaveBeenCalledWith(FEE_BANK_TIMEOUT_MS);
    expect((await getDb().select().from(feeInvoices).where(eq(feeInvoices.userId, userId))).length).toBe(1);
    hung.clear();
    expect((await pay()).status).toBe(201);
  });

  it("«Перевірити статус» із завислим банком віддає збережений статус", async () => {
    shortTimeout();
    const userId = await debtor();
    const invoice = await open(userId);
    hung.add("status");
    expect(await check(invoice)).toEqual({ status: "created", balanceKop: AMOUNT });
  });
});
