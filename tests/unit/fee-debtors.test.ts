// Боржники комісії в адмінці й ручне коригування: лише адміністратор, причина й код другого фактора, запис без
// invoice_id із поштою модератора. D1 справжній (miniflare).

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as { id: string; email: string } | null }));
const admin = vi.hoisted(() => ({ sendAdminNotice: vi.fn() }));
vi.mock("@/lib/server/admin", () => ({ getAdmin: async () => (session.user?.id === "db-admin" ? session.user : null), adminPolicy: () => ({}) }));
vi.mock("@/lib/server/auth", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/server/mail", () => admin);
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { POST as ADJUST } from "@/app/api/admin/fee-debtors/[userId]/adjust/route";
import { feeEntries } from "@/db/schema";
import { parseAdjustmentKop } from "@/lib/fees/adjustment";
import { getDb } from "@/lib/server/db";
import { listFeeDebtors } from "@/lib/server/fee-debtors";
import { makeUser, useTestD1 } from "../helpers/d1";
import { ctxOf, jsonRequest } from "../helpers/route-fixtures";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
const NOW = Date.parse("2026-12-01T10:00:00Z");
const accrue = (userId: string, amount: number, createdAt: number) =>
  getDb().insert(feeEntries).values({ id: `acc-${userId}-${createdAt}`, userId, kind: "accrual", amount, dealId: `d-${userId}-${createdAt}`, stageId: "s1", createdBy: "system", createdAt });
const adjust = (userId: string, body: unknown) => ADJUST(jsonRequest("POST", body), ctxOf({ userId }));
const adjustments = (userId: string) => getDb().select().from(feeEntries).where(eq(feeEntries.userId, userId)).then((rows) => rows.filter((row) => row.kind === "adjustment"));
const BODY = { amountKop: -2000, reason: "Подвійне нарахування", totp: "000000" };

beforeAll(async () => {
  ctx = await useTestD1();
  for (const id of ["db-late", "db-fresh", "db-zero"]) await makeUser(ctx.db, id);
  await accrue("db-fresh", 9000, Date.parse("2026-11-10T10:00:00Z"));
  await accrue("db-late", 5000, Date.parse("2026-05-10T10:00:00Z"));
});
afterAll(async () => {
  delete process.env.ADMIN_TOTP_SECRET;
  await ctx.close();
});
beforeEach(() => {
  delete process.env.ADMIN_TOTP_SECRET;
  session.user = { id: "db-admin", email: "mod@example.com" };
});

describe("боржники й коригування", () => {
  it("список: прострочені зверху, з боргом, простроченою частиною й строком; без боргу людини немає", async () => {
    const rows = await listFeeDebtors(NOW);
    expect(rows.map((row) => [row.userId, row.balanceKop, row.overdueKop])).toEqual([
      ["db-late", 5000, 5000],
      ["db-fresh", 9000, 0],
    ]);
    expect(rows[0]).toMatchObject({ email: "db-late@example.com", deleted: false, dueAt: "2026-07-14T20:59:59.999Z" });
  });

  it("не адміністратор, без причини, з нульовою сумою чи без коду другого фактора запису немає", async () => {
    session.user = { id: "db-late", email: "db-late@example.com" };
    expect((await adjust("db-late", BODY)).status).toBe(404);
    session.user = { id: "db-admin", email: "mod@example.com" };
    expect((await adjust("db-late", { ...BODY, reason: " " })).status).toBe(400);
    expect((await adjust("db-late", { ...BODY, amountKop: 0 })).status).toBe(400);
    expect((await adjust("db-late", { ...BODY, amountKop: 1.5 })).status).toBe(400);
    process.env.ADMIN_TOTP_SECRET = "JBSWY3DPEHPK3PXP";
    expect((await adjust("db-late", { ...BODY, totp: "" })).status).toBe(403);
    expect(await adjustments("db-late")).toEqual([]);
  });

  it("коригування записує причину, модератора й час без invoice_id і змінює борг", async () => {
    expect((await adjust("db-late", BODY)).status).toBe(201);
    expect(await adjustments("db-late")).toMatchObject([{ amount: -2000, note: "Подвійне нарахування", createdBy: "mod@example.com", invoiceId: null, dealId: null }]);
    expect((await listFeeDebtors(NOW)).find((row) => row.userId === "db-late")).toMatchObject({ balanceKop: 3000, overdueKop: 3000 });
    expect((await adjust("db-zero", { ...BODY, amountKop: 1500 })).status).toBe(201);
    expect((await listFeeDebtors(NOW)).map((row) => row.userId)).toContain("db-zero");
    expect((await adjust("nobody", BODY)).status).toBe(404);
  });

  it("сума з форми: гривні з копійками в копійки", () => {
    expect(["150", "150,5", "150.05", "1 000"].map(parseAdjustmentKop)).toEqual([15_000, 15_050, 15_005, 100_000]);
    expect(["", "0", "-5", "1,234", "100001", "abc"].map(parseAdjustmentKop)).toEqual([null, null, null, null, null, null]);
  });
});
