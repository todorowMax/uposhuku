import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/placement/route";
import { LEGAL_VERSIONS } from "@/lib/legal/config";
import * as feeRepo from "@/lib/server/fee-repo";
import * as dealsPayments from "@/lib/server/payment-repo";
import * as placementCreateRepo from "@/lib/server/placement-invoice-create-repo";
import { handleInvoiceStatus } from "@/lib/server/monobank-events";
import { applyInvoiceStatus, createPlacementInvoice, getPlacementInvoice } from "@/lib/server/placement-invoice-repo";
import { getPlacement } from "@/lib/server/placement-repo";
import { logServer } from "@/lib/telemetry/log";
import { makeUser, useTestD1 } from "../helpers/d1";

const userId = "placement-user";
let ctx: Awaited<ReturnType<typeof useTestD1>>;
vi.mock("@/lib/server/auth", () => ({ getSessionUser: async () => ({ id: userId }) }));
vi.mock("@/lib/server/legal-gate", () => ({ legalGate: async () => null }));
vi.mock("@/lib/server/placement-paid", () => ({ announcePlacementPaid: vi.fn() }));
vi.mock("@/lib/server/realtime", () => ({ pushGlobal: vi.fn() }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn() }));

beforeAll(async () => {
  ctx = await useTestD1();
  await makeUser(ctx.db, userId);
});
afterAll(async () => { await ctx?.close(); });
beforeEach(async () => {
  vi.stubEnv("MONOBANK_TOKEN", "test-token");
  await ctx.db.batch([
    ctx.db.prepare("delete from placement_invoices where user_id = ?").bind(userId),
    ctx.db.prepare("delete from payments where user_id = ?").bind(userId),
  ]);
});

const request = (offerVersion: unknown, amount = 100, targetTier?: number) =>
  new Request("https://other.example/api/placement", { method: "POST", body: JSON.stringify({ amount, offerVersion, targetTier }) });

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("повертає чинну версію оферти разом з даними розміщення", async () => {
  const response = await GET();
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toMatchObject({ placement: { total: 0 }, pendingInvoice: null, offerVersion: LEGAL_VERSIONS.offer });
});

it.each([
  [undefined, 400, "placement_offer_required"],
  [null, 400, "placement_offer_required"],
  [true, 400, "placement_offer_required"],
  ["", 400, "placement_offer_required"],
  ["2026-02-31", 400, "placement_offer_required"],
  ["2026-11-01", 409, "placement_offer_changed"],
])("відхиляє версію %s до звернення в банк", async (version, status, code) => {
  vi.stubEnv("MONOBANK_TOKEN", "test-token");
  const fetchBank = vi.fn().mockResolvedValue(Response.json({ invoiceId: "inv-placement", pageUrl: "https://pay.example/placement" }));
  vi.stubGlobal("fetch", fetchBank);

  const response = await POST(request(version));
  expect(response.status).toBe(status);
  expect(await response.json()).toMatchObject({ code });
  expect(fetchBank).not.toHaveBeenCalled();
  expect(await ctx.db.prepare("select id from placement_invoices").all()).toMatchObject({ results: [] });
});

it("передає абсолютний URL іконки розміщення в кошику Monobank", async () => {
  vi.stubEnv("SITE_URL", "https://dev.findlyfy.test/");
  vi.stubEnv("MONOBANK_TOKEN", "test-token");
  const acceptedAt = 1_796_201_000_000;
  const now = vi.spyOn(Date, "now").mockReturnValue(acceptedAt);
  const fetchBank = vi.fn<(url: string, init: RequestInit) => Promise<Response>>().mockImplementation(async () => {
    now.mockReturnValue(acceptedAt + 1_000);
    return Response.json({ invoiceId: "inv-placement", pageUrl: "https://pay.example/placement" });
  });
  vi.stubGlobal("fetch", fetchBank);

  const response = await POST(request(LEGAL_VERSIONS.offer));
  expect(response.status).toBe(201);
  const { id } = await response.json() as { id: string };
  expect(await ctx.db.prepare("select offer_version, offer_accepted_at, created_at from placement_invoices where id = ?").bind(id).first()).toEqual({
    offer_version: LEGAL_VERSIONS.offer, offer_accepted_at: acceptedAt, created_at: acceptedAt,
  });
  const [, init] = fetchBank.mock.calls[0];
  expect(JSON.parse(String(init.body))).toMatchObject({
    amount: 10_000,
    merchantPaymInfo: {
      basketOrder: [{
        name: "Розміщення на карті Findlyfy, 100 ₴", qty: 1, sum: 10_000, code: "placement",
        icon: "https://dev.findlyfy.test/monobank/placement.png",
      }],
    },
  });
});

const start = () => POST(request(LEGAL_VERSIONS.offer));
const created = () => Response.json({ invoiceId: "bank-test-new", pageUrl: "https://pay.example/placement" });
const bankStatus = (reference: string, invoiceId = "bank-test-new") => ({
  invoiceId, reference, status: "success", amount: 10_000, ccy: 980, modifiedDate: "2026-12-01T10:00:00Z",
}) as const;
const bankReference = (init: RequestInit) => (JSON.parse(String(init.body)) as { merchantPaymInfo: { reference: string } }).merchantPaymInfo.reference;

it("два одночасні POST створюють один рахунок і мають запис у базі до виклику банку", async () => {
  let startBank!: (id: string) => void;
  let finishBank!: (response: Response) => void;
  const started = new Promise<string>((resolve) => { startBank = resolve; });
  const reply = new Promise<Response>((resolve) => { finishBank = resolve; });
  const fetchBank = vi.fn((_url: string, init: RequestInit) => {
    startBank(bankReference(init));
    return reply;
  });
  vi.stubGlobal("fetch", fetchBank);
  const first = start();
  try {
    const id = await started;
    expect(await getPlacementInvoice(id, userId)).toMatchObject({ status: "creating", invoiceId: "pending:" + id });
    expect((await start()).status).toBe(409);
  } finally {
    finishBank(created());
    expect((await first).status).toBe(201);
  }
  expect(fetchBank).toHaveBeenCalledTimes(1);
});

it("втрачену відповідь лишає для звірки; повтор не звертається до create, вебхук відновлює платіж", async () => {
  let reference = "";
  const fetchBank = vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method === "GET") return Response.json(bankStatus(reference));
    expect(init.signal).toBeInstanceOf(AbortSignal);
    reference = bankReference(init);
    throw new Error("test lost response");
  });
  vi.stubGlobal("fetch", fetchBank);
  expect((await start()).status).toBe(502);
  expect(await (await GET()).json()).toMatchObject({ pendingInvoice: { id: reference, amount: 100 } });
  expect((await start()).status).toBe(409);
  expect(fetchBank).toHaveBeenCalledTimes(1);
  expect(await handleInvoiceStatus(bankStatus(reference))).toBe(true);
  expect(await getPlacementInvoice(reference, userId)).toMatchObject({ status: "success", invoiceId: "bank-test-new" });
  expect((await getPlacement(userId)).payments).toHaveLength(1);
});

it("вебхук до відповіді create прив’язує рахунок, а пізній attach не відкочує success", async () => {
  let reference = "";
  const fetchBank = vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method === "GET") return Response.json(bankStatus(reference));
    reference = bankReference(init);
    expect(await handleInvoiceStatus(bankStatus(reference))).toBe(true);
    return created();
  });
  vi.stubGlobal("fetch", fetchBank);
  const response = await start();
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ code: "placement_quote_changed" });
  expect(await getPlacementInvoice(reference, userId)).toMatchObject({ status: "success", invoiceId: "bank-test-new" });
  expect((await getPlacement(userId)).payments).toHaveLength(1);
});

it("вебхук застосовує оплату, коли create прив'язав рахунок між двома перевірками", async () => {
  const reference = "pin_c0ffee12";
  const invoiceId = "bank-placement-attach-race";
  await placementCreateRepo.reservePlacementInvoice({
    id: reference, userId, amount: 100, offerVersion: LEGAL_VERSIONS.offer, offerAcceptedAt: 900,
  });
  const findReserved = placementCreateRepo.findReservedPlacementInvoice;
  const reservation = vi.spyOn(placementCreateRepo, "findReservedPlacementInvoice").mockImplementationOnce(async (id) => {
    // Перший пошук за ID банку вже нічого не знайшов; тепер POST завершує прив'язку.
    expect(await placementCreateRepo.attachPlacementInvoice(id, invoiceId)).toBe(true);
    return findReserved(id);
  });
  const fee = vi.spyOn(feeRepo, "applyFeeWebhookStatus");
  const deal = vi.spyOn(dealsPayments, "findPaymentByInvoice");

  expect(await handleInvoiceStatus(bankStatus(reference, invoiceId))).toBe(true);
  expect(reservation).toHaveBeenCalledOnce();
  expect(fee).not.toHaveBeenCalled();
  expect(deal).not.toHaveBeenCalled();
  expect(await getPlacementInvoice(reference, userId)).toMatchObject({ status: "success", invoiceId });
  expect((await getPlacement(userId)).payments).toHaveLength(1);
});

it("вебхук з іншою сумою або непідтвердженим reference не прив’язує рахунок", async () => {
  let reference = "";
  const fetchBank = vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method === "GET") return Response.json(bankStatus("different-reference"));
    reference = bankReference(init);
    throw new Error("test lost response");
  });
  vi.stubGlobal("fetch", fetchBank);
  expect((await start()).status).toBe(502);
  expect(await handleInvoiceStatus({ ...bankStatus(reference), amount: 5_000 })).toBe(true);
  expect(fetchBank).toHaveBeenCalledTimes(1);
  expect(await handleInvoiceStatus(bankStatus(reference))).toBe(true);
  expect(await getPlacementInvoice(reference, userId)).toMatchObject({ status: "creating", invoiceId: "pending:" + reference });
  expect((await getPlacement(userId)).payments).toEqual([]);
});

const oldInvoice = () => createPlacementInvoice({
  id: "pin_old", invoiceId: "bank-test-old", userId, amount: 100, offerVersion: LEGAL_VERSIONS.offer, offerAcceptedAt: 900,
}, 1_000);

it("старий рахунок при недоступному банку зберігається й блокує create", async () => {
  await oldInvoice();
  const fetchBank = vi.fn().mockRejectedValue(new Error("test bank unavailable"));
  vi.stubGlobal("fetch", fetchBank);
  expect((await start()).status).toBe(502);
  expect(fetchBank).toHaveBeenCalledTimes(1);
  expect(fetchBank.mock.calls[0][1].method).toBe("GET");
  expect(await getPlacementInvoice("pin_old", userId)).toMatchObject({ status: "created" });
});

it("активний старий рахунок замінюється лише після успішної інвалідації", async () => {
  await oldInvoice();
  const fetchBank = vi.fn(async (url: string, init: RequestInit) => {
    if (init.method === "GET") return Response.json({ ...bankStatus("pin_old", "bank-test-old"), status: "created" });
    if (url.endsWith("/remove")) return new Response(null);
    return created();
  });
  vi.stubGlobal("fetch", fetchBank);
  expect((await start()).status).toBe(201);
  expect(fetchBank.mock.calls.map(([url]) => url.split("?")[0].split("/").at(-1))).toEqual(["status", "remove", "create"]);
  expect(await getPlacementInvoice("pin_old", userId)).toMatchObject({ status: "expired" });
});

it("API рахує доплату до вибраного рівня за актуальною сумою", async () => {
  await oldInvoice();
  await applyInvoiceStatus(bankStatus("pin_old", "bank-test-old"));
  const fetchBank = vi.fn();
  vi.stubGlobal("fetch", fetchBank);
  const response = await POST(request(LEGAL_VERSIONS.offer, 150, 3));
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ code: "placement_quote_changed" });
  expect(fetchBank).not.toHaveBeenCalled();
});

it("не створює рахунок за застарілою доплатою, якщо попередню оплату повернули перед резервом", async () => {
  await oldInvoice();
  await applyInvoiceStatus(bankStatus("pin_old", "bank-test-old"));
  const reserve = placementCreateRepo.reservePlacementInvoice;
  vi.spyOn(placementCreateRepo, "reservePlacementInvoice").mockImplementationOnce(async (input) => {
    await applyInvoiceStatus({
      ...bankStatus("pin_old", "bank-test-old"), status: "reversed", finalAmount: 0, modifiedDate: "2026-12-01T10:01:00Z",
    });
    return reserve(input);
  });
  const fetchBank = vi.fn().mockImplementation(created);
  vi.stubGlobal("fetch", fetchBank);
  const response = await POST(request(LEGAL_VERSIONS.offer, 200, 3));
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ code: "placement_quote_changed" });
  expect(fetchBank).not.toHaveBeenCalled();
  expect(await ctx.db.prepare("select id from placement_invoices where status = 'creating'").first()).toBeNull();
});

it("помилка збереження резерву не викликає банк і не потрапляє в журнал із параметрами", async () => {
  vi.spyOn(placementCreateRepo, "reservePlacementInvoice").mockRejectedValueOnce(new Error("private quote inputs"));
  const fetchBank = vi.fn();
  vi.stubGlobal("fetch", fetchBank);
  expect((await POST(request(LEGAL_VERSIONS.offer, 300, 3))).status).toBe(502);
  expect(fetchBank).not.toHaveBeenCalled();
  expect(logServer).toHaveBeenCalledWith(expect.objectContaining({
    event: "placement_invoice_failed", userId, detail: expect.objectContaining({ operationId: expect.stringMatching(/^pin_/) }),
  }));
  expect(JSON.stringify(vi.mocked(logServer).mock.calls)).not.toContain("private quote inputs");
});

it("після втрати відповіді браузер може знайти створений рахунок за локальним ID", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(created));
  const response = await start();
  expect(response.status).toBe(201);
  const { id } = await response.json() as { id: string };
  expect(await (await GET()).json()).toMatchObject({ pendingInvoice: { id, amount: 100, status: "created" } });
});

it("якщо старий рахунок встигли оплатити під час інвалідації, новий не створюється", async () => {
  await oldInvoice();
  let checked = false;
  const fetchBank = vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method === "GET") {
      const current = checked ? "success" : "created";
      checked = true;
      return Response.json({ ...bankStatus("pin_old", "bank-test-old"), status: current });
    }
    return Response.json({ errCode: "41" }, { status: 400 });
  });
  vi.stubGlobal("fetch", fetchBank);
  expect(await (await start()).json()).toMatchObject({ code: "placement_quote_changed" });
  expect(fetchBank.mock.calls.map(([url]) => url.split("?")[0].split("/").at(-1))).toEqual(["status", "remove", "status"]);
  expect((await getPlacement(userId)).total).toBe(100);
});

it("приймає суму вище за ціну рівня й відхиляє нижчу", async () => {
  vi.stubEnv("MONOBANK_TOKEN", "test-token");
  const fetchBank = vi.fn().mockImplementation(created);
  vi.stubGlobal("fetch", fetchBank);
  const response = await POST(request(LEGAL_VERSIONS.offer, 101, 2));
  expect(response.status).toBe(201);
  expect(JSON.parse(String(fetchBank.mock.calls[0][1].body)).amount).toBe(10_100);
});
