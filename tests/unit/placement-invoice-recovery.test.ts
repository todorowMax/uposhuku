import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/admin/placements/invoices/[id]/recover/route";
import { decodeBase32, totpCode } from "@/lib/admin/totp";
import { LEGAL_VERSIONS } from "@/lib/legal/config";
import { getPlacementInvoiceStatus, MonobankError } from "@/lib/monobank/client";
import { handleInvoiceStatus } from "@/lib/server/monobank-events";
import { readPlacementInvoiceRecovery } from "@/lib/server/placement-invoice-recovery-repo";
import { reconcilePlacementInvoices } from "@/lib/server/placement-reconcile";
import { announcePlacementPaid } from "@/lib/server/placement-paid";
import { pushGlobal } from "@/lib/server/realtime";
import { logServer } from "@/lib/telemetry/log";
import { makeUser, useTestD1 } from "../helpers/d1";

const access = vi.hoisted(() => ({ admin: null as { id: string } | null }));
vi.mock("@/lib/server/admin", () => ({ getAdmin: async () => access.admin }));
vi.mock("@/lib/monobank/client", async (original) => ({ ...await original<Record<string, unknown>>(), getPlacementInvoiceStatus: vi.fn() }));
vi.mock("@/lib/server/placement-paid", () => ({ announcePlacementPaid: vi.fn() }));
vi.mock("@/lib/server/realtime", () => ({ pushGlobal: vi.fn() }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn() }));

const SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const OLD = 100;
let ctx: Awaited<ReturnType<typeof useTestD1>>;
let counter = 0;
let userId: string;
let local: string;
let bankId: string;
const good = () => ({
  invoiceId: bankId, reference: local, ccy: 980, amount: 10_000, finalAmount: 10_000, status: "success",
  modifiedDate: "2026-12-01T10:00:00Z",
}) as const;
const putAdmin = async (label: string) => {
  const id = "recover-admin-" + counter + "-" + label;
  await makeUser(ctx.db, id);
  access.admin = { id };
  return id;
};
const code = () => totpCode(decodeBase32(SECRET)!, Math.floor(Date.now() / 30_000));
const recover = (body: object, origin: string | null = "https://admin.example.test") => POST(new Request("https://admin.example.test/recover", {
  method: "POST", body: JSON.stringify(body), ...(origin && { headers: { origin } }),
}), {
  params: Promise.resolve({ id: local }),
});
const ledger = () => ctx.db.prepare("select id, amount from payments where user_id = ?").bind(userId).all<{ id: string; amount: number }>();

beforeAll(async () => { ctx = await useTestD1(); });
afterAll(async () => { await ctx?.close(); });
beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv("ADMIN_TOTP_SECRET", SECRET);
  vi.stubEnv("MONOBANK_TOKEN", "test-token");
  counter += 1;
  userId = "recover-owner-" + counter;
  local = "pin_" + counter.toString(16).padStart(8, "0");
  bankId = "bank-test-candidate-" + counter;
  await makeUser(ctx.db, userId);
  await putAdmin("first");
  await ctx.db.prepare("insert into placement_invoices (id, user_id, invoice_id, amount, status, offer_version, offer_accepted_at, created_at, updated_at) values (?, ?, ?, 100, 'creating', ?, ?, ?, ?)")
    .bind(local, userId, "pending:" + local, LEGAL_VERSIONS.offer, OLD, OLD, OLD).run();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("без адміна, дійсного коду чи коректного ID запит не доходить до банку", async () => {
  access.admin = null;
  expect((await recover({ bankInvoiceId: bankId, totp: await code() })).status).toBe(404);
  await putAdmin("retry");
  expect((await recover({ bankInvoiceId: bankId, totp: "no-code" })).status).toBe(403);
  expect((await recover({ bankInvoiceId: "https://example.test/other", totp: await code() })).status).toBe(400);
  expect(getPlacementInvoiceStatus).not.toHaveBeenCalled();
  expect(await readPlacementInvoiceRecovery(local)).toMatchObject({ invoice: { status: "creating" }, audit: null });
});

it("відсіює сторонній або відсутній Origin до банку й до використання коду", async () => {
  const submitted = { bankInvoiceId: bankId, totp: await code() };
  expect((await recover(submitted, "https://outside.example.test")).status).toBe(403);
  expect((await recover(submitted, null)).status).toBe(403);
  expect(getPlacementInvoiceStatus).not.toHaveBeenCalled();
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue(good());
  expect((await recover(submitted)).status).toBe(200);
});

it.each([
  { invoiceId: "not-requested" }, { reference: "pin_aaaaaaaa" }, { reference: undefined },
  { amount: 9_900 }, { ccy: 840 }, { ccy: undefined }, { modifiedDate: "invalid" },
])("розбіжність у доказі банку не прив’язує резерв (%j)", async (override) => {
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue({ ...good(), ...override });
  const result = await recover({ bankInvoiceId: bankId, totp: await code() });
  expect(result.status).toBe(409);
  expect(result.headers.get("cache-control")).toBe("private, no-store");
  expect(await readPlacementInvoiceRecovery(local)).toMatchObject({ invoice: { status: "creating", invoiceId: "pending:" + local }, audit: null });
  expect((await ledger()).results).toEqual([]);
});

it("збій банку зберігає резерв і не виводить номер рахунку, повідомлення чи код", async () => {
  const fakeSecret = "synthetic-provider-only";
  vi.mocked(getPlacementInvoiceStatus).mockRejectedValue(new MonobankError(fakeSecret + bankId, 404, fakeSecret));
  const result = await recover({ bankInvoiceId: bankId, totp: await code() });
  expect(result.status).toBe(503);
  const surfaces = (await result.text()) + JSON.stringify(vi.mocked(logServer).mock.calls);
  expect(surfaces).not.toContain(fakeSecret);
  expect(surfaces).not.toContain(bankId);
  expect(await readPlacementInvoiceRecovery(local)).toMatchObject({ invoice: { status: "creating" }, audit: null });
});

it("підтверджує зарахування один раз, повторне звіряння бере відомий ID і не переписує аудит", async () => {
  const actor = access.admin?.id;
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue(good());
  const first = await recover({ bankInvoiceId: bankId, totp: await code() });
  expect(await first.json()).toEqual({ status: "success" });
  const audit = (await readPlacementInvoiceRecovery(local))?.audit;
  expect(audit).toEqual({ invoiceLocalId: local, adminUserId: actor, userId, bankStatus: "success", checkedAt: expect.any(Number) });
  await putAdmin("retry");
  expect(await (await recover({ totp: await code() })).json()).toEqual({ status: "success" });
  expect((await readPlacementInvoiceRecovery(local))?.audit).toEqual(audit);
  expect((await ledger()).results).toEqual([{ id: "pay_mono_" + bankId, amount: 100 }]);
  expect(announcePlacementPaid).toHaveBeenCalledTimes(1);
  await expect(ctx.db.prepare("update placement_invoice_recoveries set bank_status = 'failure' where invoice_local_id = ?").bind(local).run()).rejects.toThrow();
  await expect(ctx.db.prepare("delete from placement_invoice_recoveries where invoice_local_id = ?").bind(local).run()).rejects.toThrow();
  await expect(ctx.db.prepare("insert or replace into placement_invoice_recoveries values (?, ?, ?, ?, ?)")
    .bind(local, "replacement-operator", userId, "failure", Date.now()).run()).rejects.toThrow("append-only");
  expect((await readPlacementInvoiceRecovery(local))?.audit).toEqual(audit);
});

it("відмова CAS-запису відкочує запис аудиту тієї самої транзакції", async () => {
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue(good());
  await ctx.db.prepare("create trigger test_reject_placement_attach before update of invoice_id on placement_invoices begin select raise(abort, 'test write failure'); end").run();
  try {
    expect((await recover({ bankInvoiceId: bankId, totp: await code() })).status).toBe(503);
    expect(await readPlacementInvoiceRecovery(local)).toMatchObject({ invoice: { status: "creating" }, audit: null });
    expect((await ledger()).results).toEqual([]);
  } finally {
    await ctx.db.prepare("drop trigger test_reject_placement_attach").run();
  }
});

it("старий резерв після прив’язки підхоплює cron, якщо запис оплати перервався", async () => {
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue(good());
  await ctx.db.prepare("create trigger test_reject_placement_payment before insert on payments begin select raise(abort, 'test ledger failure'); end").run();
  try {
    const result = await recover({ bankInvoiceId: bankId, totp: await code() });
    expect(result.status).toBe(202);
    expect(await result.json()).toEqual({ status: "check_pending" });
    expect(await readPlacementInvoiceRecovery(local)).toMatchObject({ invoice: { status: "created", createdAt: OLD }, audit: { bankStatus: "success" } });
  } finally {
    await ctx.db.prepare("drop trigger test_reject_placement_payment").run();
  }
  expect(await reconcilePlacementInvoices()).toMatchObject({ credited: 1 });
  expect((await ledger()).results).toEqual([{ id: "pay_mono_" + bankId, amount: 100 }]);
  expect(announcePlacementPaid).toHaveBeenCalledTimes(1);
});

it("вебхук і оператор можуть перевірити одночасно, проводка одна", async () => {
  let entered!: () => void;
  let resume!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const pause = new Promise<void>((resolve) => { resume = resolve; });
  vi.mocked(getPlacementInvoiceStatus).mockImplementationOnce(async () => {
    entered();
    await pause;
    return good();
  }).mockResolvedValueOnce(good());
  const manual = recover({ bankInvoiceId: bankId, totp: await code() });
  await started;
  try {
    expect(await handleInvoiceStatus(good())).toBe(true);
  } finally {
    resume();
  }
  expect(await (await manual).json()).toEqual({ status: "success" });
  expect((await ledger()).results).toEqual([{ id: "pay_mono_" + bankId, amount: 100 }]);
  expect((await readPlacementInvoiceRecovery(local))?.audit).toBeNull();
  expect(announcePlacementPaid).toHaveBeenCalledTimes(1);

  await putAdmin("retry");
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue(good());
  expect(await (await recover({ bankInvoiceId: bankId, totp: await code() })).json()).toEqual({ status: "success" });
  expect((await readPlacementInvoiceRecovery(local))?.audit).toBeNull();
  expect((await ledger()).results).toHaveLength(1);
  expect(announcePlacementPaid).toHaveBeenCalledTimes(1);

  await putAdmin("mismatch");
  vi.mocked(getPlacementInvoiceStatus).mockClear();
  expect((await recover({ bankInvoiceId: bankId + "-different", totp: await code() })).status).toBe(409);
  expect(getPlacementInvoiceStatus).not.toHaveBeenCalled();
});

it("два адміністратори не можуть прив’язати різні рахунки до одного резерву", async () => {
  let entered!: () => void;
  let resume!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  const pause = new Promise<void>((resolve) => { resume = resolve; });
  const secondId = "bank-test-second-" + counter;
  vi.mocked(getPlacementInvoiceStatus).mockImplementationOnce(async () => {
    entered();
    await pause;
    return good();
  }).mockResolvedValueOnce({ ...good(), invoiceId: secondId });
  const first = recover({ bankInvoiceId: bankId, totp: await code() });
  await started;
  let winner;
  try {
    winner = await putAdmin("second");
    expect((await recover({ bankInvoiceId: secondId, totp: await code() })).status).toBe(200);
  } finally {
    resume();
  }
  expect((await first).status).toBe(409);
  expect(await readPlacementInvoiceRecovery(local)).toMatchObject({ invoice: { invoiceId: secondId }, audit: { adminUserId: winner } });
  expect((await ledger()).results).toEqual([{ id: "pay_mono_" + secondId, amount: 100 }]);
});

it.each(["created", "processing", "expired", "reversed"] as const)("прив’язує підтверджений статус %s без зарахування", async (status) => {
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue({ ...good(), status, ...(status === "reversed" && { finalAmount: 0 }) });
  const result = await recover({ bankInvoiceId: bankId, totp: await code() });
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({ status });
  expect(await readPlacementInvoiceRecovery(local)).toMatchObject({ invoice: { invoiceId: bankId }, audit: { bankStatus: status } });
  expect((await ledger()).results).toEqual([]);
  expect(announcePlacementPaid).not.toHaveBeenCalled();
});

it("збій сповіщення не змінює результат зарахування і карта отримує сигнал", async () => {
  vi.mocked(getPlacementInvoiceStatus).mockResolvedValue(good());
  vi.mocked(announcePlacementPaid).mockRejectedValueOnce(new Error("synthetic notification failure"));
  const first = await recover({ bankInvoiceId: bankId, totp: await code() });
  expect(first.status).toBe(200);
  expect(await first.json()).toEqual({ status: "success" });
  expect((await readPlacementInvoiceRecovery(local))?.audit?.bankStatus).toBe("success");
  expect((await ledger()).results).toEqual([{ id: "pay_mono_" + bankId, amount: 100 }]);
  expect(pushGlobal).toHaveBeenCalledExactlyOnceWith({ t: "map" });

  await putAdmin("retry");
  expect((await recover({ totp: await code() })).status).toBe(200);
  expect(announcePlacementPaid).toHaveBeenCalledTimes(1);
  expect(pushGlobal).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(vi.mocked(logServer).mock.calls)).not.toContain("synthetic notification failure");
});
