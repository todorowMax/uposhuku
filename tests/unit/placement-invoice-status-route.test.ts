import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/placement/invoices/[id]/route";
import { LEGAL_VERSIONS } from "@/lib/legal/config";
import type * as monobank from "@/lib/monobank/client";
import { getPlacementInvoiceStatus, MonobankError, removeInvoice } from "@/lib/monobank/client";
import { getSessionUser } from "@/lib/server/auth";
import { applyInvoiceStatus, createPlacementInvoice } from "@/lib/server/placement-invoice-repo";
import { reconcilePlacementInvoices } from "@/lib/server/placement-reconcile";
import { announcePlacementPaid } from "@/lib/server/placement-paid";
import { logServer } from "@/lib/telemetry/log";
import { makeUser, useTestD1 } from "../helpers/d1";

vi.mock("@/lib/server/auth", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/monobank/client", async (original) => ({ ...await original<typeof monobank>(), getPlacementInvoiceStatus: vi.fn(), removeInvoice: vi.fn() }));
vi.mock("@/lib/server/placement-paid", () => ({ announcePlacementPaid: vi.fn() }));
vi.mock("@/lib/server/realtime", () => ({ pushGlobal: vi.fn() }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn() }));

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const owner = { id: "route-placement-owner", email: "route@example.test", name: null, via: "email" } as const;
const fallbackStatus = { invoiceId: "provider-test-id", status: "success", amount: 10_000, modifiedDate: "2026-12-01T10:00:00Z" } as const;
const operation = "pin_abcd1234";
const check = () => GET(new Request("https://findlyfy.test/api/placement/invoices/" + operation), { params: Promise.resolve({ id: operation }) });

beforeAll(async () => {
  ctx = await useTestD1();
  await makeUser(ctx.db, owner.id);
});
afterAll(async () => {
  await ctx?.close();
});
beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(getSessionUser).mockResolvedValue(owner);
  await ctx.db.batch([
    ctx.db.prepare("delete from placement_invoices where user_id = ?").bind(owner.id),
    ctx.db.prepare("delete from payments where user_id = ?").bind(owner.id),
  ]);
  await createPlacementInvoice({ id: operation, userId: owner.id, invoiceId: fallbackStatus.invoiceId, amount: 100, offerVersion: LEGAL_VERSIONS.offer, offerAcceptedAt: 900 }, 1_000);
  await applyInvoiceStatus(fallbackStatus, 2_000);
  await ctx.db.prepare("update placement_invoices set status = 'processing', modified_date = '2026-12-01T10:00:01Z' where id = ?").bind(operation).run();
});

it("без власника звірка не викликає банк", async () => {
  vi.mocked(getSessionUser).mockResolvedValue({ ...owner, id: "different-test-owner" });
  expect((await check()).status).toBe(404);
  expect(getPlacementInvoiceStatus).not.toHaveBeenCalled();
});

it("після відповіді банку відновлює старий статус без повторного зарахування або події", async () => {
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue(fallbackStatus);
  const response = await check();
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toMatchObject({ status: "success", placement: { total: 100 } });
  expect(getPlacementInvoiceStatus).toHaveBeenCalledExactlyOnceWith(fallbackStatus.invoiceId);
  expect(announcePlacementPaid).not.toHaveBeenCalled();
  await check();
  expect(getPlacementInvoiceStatus).toHaveBeenCalledTimes(1);
});

it.each([new MonobankError("private provider response", 502, "41"), new Error("private connection detail")])(
  "збій банку зберігає статус, журнал містить лише безпечні поля",
  async (issue) => {
    vi.mocked(getPlacementInvoiceStatus).mockRejectedValue(issue);
    expect(await (await check()).json()).toMatchObject({ status: "processing", placement: { total: 100 } });
    expect(announcePlacementPaid).not.toHaveBeenCalled();
    expect(logServer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      event: "placement_invoice_check_failed",
      userId: owner.id,
      detail: { operationId: operation, status: issue instanceof MonobankError ? 502 : null, code: issue instanceof MonobankError ? "41" : null },
    }));
    expect(JSON.stringify(vi.mocked(logServer).mock.calls)).not.toContain("private");
    expect(JSON.stringify(vi.mocked(logServer).mock.calls)).not.toContain(fallbackStatus.invoiceId);
  },
);

it.each(["processing", "failure", "expired"])("фонова звірка перевіряє давнє суперечливе зарахування (%s)", async (localStatus) => {
  await ctx.db.prepare("update placement_invoices set status = ? where id = ?").bind(localStatus, operation).run();
  vi.stubEnv("MONOBANK_TOKEN", "test-token");
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue({ ...fallbackStatus, status: "reversed", finalAmount: 0 });
  try {
    expect(await reconcilePlacementInvoices(3 * 24 * 60 * 60_000)).toEqual({ checked: 1, credited: 0, errors: 0 });
    const row = await ctx.db.prepare("select status from placement_invoices where id = ?").bind(operation).first();
    expect(row).toEqual({ status: "reversed" });
    expect(announcePlacementPaid).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

it("GET відновлює expired із наявною проводкою лише після підтвердження банку", async () => {
  await ctx.db.prepare("update placement_invoices set status = 'expired' where id = ?").bind(operation).run();
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue(fallbackStatus);
  expect(await (await check()).json()).toMatchObject({ status: "success", placement: { total: 100 } });
  expect(announcePlacementPaid).not.toHaveBeenCalled();
});

it("без проводки завершений failure не викликає банк", async () => {
  await ctx.db.batch([
    ctx.db.prepare("update placement_invoices set status = 'failure' where id = ?").bind(operation),
    ctx.db.prepare("delete from payments where user_id = ?").bind(owner.id),
  ]);
  expect(await (await check()).json()).toMatchObject({ status: "failure", placement: { total: 0 } });
  expect(getPlacementInvoiceStatus).not.toHaveBeenCalled();
});


it("неповний доказ повернення не змінює оплату й фіксується без реквізитів банку", async () => {
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue({ ...fallbackStatus, status: "reversed" });
  expect(await (await check()).json()).toMatchObject({ status: "processing", placement: { total: 100 } });
  expect(logServer).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    event: "placement_invoice_status_conflict",
    userId: owner.id,
    detail: { operationId: operation, cause: "unconfirmed_reversal" },
  }));
  expect(JSON.stringify(vi.mocked(logServer).mock.calls)).not.toContain(fallbackStatus.invoiceId);
});


const close = (origin = "https://findlyfy.test") => POST(
  new Request("https://findlyfy.test/api/placement/invoices/" + operation, { method: "POST", headers: { origin } }),
  { params: Promise.resolve({ id: operation }) },
);

const unpaid = async () => {
  await ctx.db.batch([
    ctx.db.prepare("update placement_invoices set status = 'created', modified_date = null where id = ?").bind(operation),
    ctx.db.prepare("delete from payments where user_id = ?").bind(owner.id),
  ]);
};

it("власник закриває неоплачений рахунок після свіжої відповіді банку", async () => {
  await unpaid();
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue({ ...fallbackStatus, status: "created" });
  vi.mocked(removeInvoice).mockResolvedValue(undefined);
  expect(await (await close()).json()).toMatchObject({ status: "expired", placement: { total: 0 } });
  expect(removeInvoice).toHaveBeenCalledExactlyOnceWith(fallbackStatus.invoiceId);
});

it("успішна оплата після звірки не інвалідується", async () => {
  await unpaid();
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue(fallbackStatus);
  expect(await (await close()).json()).toMatchObject({ status: "success", placement: { total: 100 } });
  expect(removeInvoice).not.toHaveBeenCalled();
});

it("інший Origin і сторонній акаунт не можуть закрити рахунок", async () => {
  expect((await close("https://other.test")).status).toBe(403);
  vi.mocked(getSessionUser).mockResolvedValue({ ...owner, id: "different-test-owner" });
  expect((await close()).status).toBe(404);
  expect(getPlacementInvoiceStatus).not.toHaveBeenCalled();
  expect(removeInvoice).not.toHaveBeenCalled();
});

it("не інвалідує рахунок, якщо банк ще обробляє оплату або не відповідає", async () => {
  await unpaid();
  vi.mocked(getPlacementInvoiceStatus).mockRejectedValueOnce(new Error("network unavailable"));
  expect((await close()).status).toBe(502);
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue({ ...fallbackStatus, status: "processing" });
  expect((await close()).status).toBe(409);
  expect(removeInvoice).not.toHaveBeenCalled();
});
