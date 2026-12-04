// Зняття з карти за рішенням модератора: профіль неопублікований, оплачений рівень обнулено записом «повернення»,
// публікація заборонена до зняття блоку. Маршрути /api/admin/placements/* і PUT /api/profile на справжній D1 у пам'яті.

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ admin: null as { id: string; email: string } | null, user: null as { id: string; email: string; name: string | null } | null }));
vi.mock("@/lib/server/auth", async () => ({ ...(await vi.importActual<Record<string, unknown>>("@/lib/server/auth")), getSessionUser: async () => state.user }));
vi.mock("@/lib/server/admin", () => ({ getAdmin: async () => state.admin }));
vi.mock("@/lib/server/realtime", () => ({ pushGlobal: vi.fn(), pushUser: vi.fn() }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { eq } from "drizzle-orm";
import { authAttempts, mapRemovals, payments, profiles } from "@/db/schema";
import { POST as LIFT } from "@/app/api/admin/placements/[userId]/lift/route";
import { POST as REMOVE } from "@/app/api/admin/placements/[userId]/remove/route";
import { PUT as SAVE } from "@/app/api/profile/route";
import { decodeBase32, totpCode } from "@/lib/admin/totp";
import { quote } from "@/lib/placement/pricing";
import { getDb } from "@/lib/server/db";
import { LEGAL_VERSIONS } from "@/lib/legal/config";
import { removeFromMap } from "@/lib/server/map-removal-repo";
import { applyInvoiceStatus, createPlacementInvoice } from "@/lib/server/placement-invoice-repo";
import { listPlacementPeople } from "@/lib/server/admin-placement-repo";
import { addPayment, getPlacement, tiersByUser, tiersFor } from "@/lib/server/placement-repo";
import { getProfile } from "@/lib/server/profile-repo";
import { ctxOf, jsonRequest, publishProfile } from "../helpers/route-fixtures";
import { makeUser, useTestD1 } from "../helpers/d1";

const SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const REASON = "Підтримка вирішила повернути гроші за розміщення.";
let ctx: Awaited<ReturnType<typeof useTestD1>>;
let adminSeq = 0;

beforeAll(async () => {
  ctx = await useTestD1();
  for (const id of ["mr-a", "mr-b", "mr-c", "mr-d"]) await makeUser(ctx.db, id);
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await getDb().delete(authAttempts);
  await getDb().delete(mapRemovals);
  await getDb().delete(payments);
  await getDb().delete(profiles);
  state.user = null;
  // Кожному тесту свій адміністратор: крок коду TOTP одноразовий на людину.
  const id = `mr-adm-${++adminSeq}`;
  await makeUser(ctx.db, id);
  state.admin = { id, email: "boss@example.com" };
});
afterEach(() => {
  delete process.env.ADMIN_TOTP_SECRET;
  delete process.env.DEPLOY_ENV;
});

const remove = (userId: string, body: Record<string, unknown> = { reason: REASON }) => REMOVE(jsonRequest("POST", body), ctxOf({ userId }));
const lift = (userId: string) => LIFT(jsonRequest("POST", {}), ctxOf({ userId }));
const code = () => totpCode(decodeBase32(SECRET)!, Math.floor(Date.now() / 1000 / 30) + 1);
const removals = (userId: string) => getDb().select().from(mapRemovals).where(eq(mapRemovals.userId, userId));
const paymentRows = (userId: string) => getDb().select().from(payments).where(eq(payments.userId, userId));
const asUser = (id: string) => {
  state.user = { id, email: `${id}@example.com`, name: null };
};
/** Збереження профілю через маршрут: поточний профіль людини з потрібним `published`. */
const save = async (userId: string, published: boolean) => {
  asUser(userId);
  const profile = await getProfile(userId);
  return SAVE(jsonRequest("PUT", { ...profile, location: { lat: 49.84, lng: 24.03 }, manualTags: ["telegram-bot", "n8n"], published }));
};

describe("зняття з карти", () => {
  it("знімає профіль, додає один мінусовий запис і обнуляє суму й рівень, а ціни інших не змінюються", async () => {
    await publishProfile("mr-a");
    await publishProfile("mr-b");
    await addPayment("mr-a", 3000);
    await addPayment("mr-b", 900);
    await addPayment("mr-c", 400);
    expect((await getPlacement("mr-a")).tier).toBeGreaterThan(1);

    const response = await remove("mr-a");
    expect(response.status).toBe(200);
    expect(((await response.json()) as { refunded: number }).refunded).toBe(3000);

    expect((await getProfile("mr-a"))?.published).toBe(false);
    const rows = await paymentRows("mr-a");
    expect(rows.filter((row) => row.amount < 0)).toHaveLength(1);
    expect(rows.find((row) => row.amount < 0)).toMatchObject({ amount: -3000, tierAfter: 1 });
    expect(rows.find((row) => row.amount < 0)?.id).toMatch(/^refund_/);
    const placement = await getPlacement("mr-a");
    expect(placement.total).toBe(0);
    expect(placement.tier).toBe(1);
    expect((await tiersByUser()).has("mr-a")).toBe(false);
    expect((await tiersFor(["mr-a"])).get("mr-a")).toBe(1);
    // Решта бачить ті самі ціни, ніби першого платника не було: прибраний і не рахується.
    expect((await getPlacement("mr-b")).prices).toEqual(quote([400]));
    expect((await getPlacement("mr-b")).total).toBe(900);
    expect((await removals("mr-a"))[0]).toMatchObject({ refunded: 3000, reason: REASON, adminEmail: "boss@example.com", liftedAt: null });
  });

  it("повторне зняття не додає другого запису й не дублює блок (409)", async () => {
    await publishProfile("mr-a");
    await addPayment("mr-a", 500);
    expect((await remove("mr-a")).status).toBe(200);
    expect((await remove("mr-a")).status).toBe(409);
    expect((await paymentRows("mr-a")).filter((row) => row.amount < 0)).toHaveLength(1);
    expect(await removals("mr-a")).toHaveLength(1);
    expect((await getPlacement("mr-a")).total).toBe(0);
  });

  it("людина без оплат: профіль знято, блок є, мінусового запису немає", async () => {
    await publishProfile("mr-d");
    expect((await remove("mr-d")).status).toBe(200);
    expect((await getProfile("mr-d"))?.published).toBe(false);
    expect(await paymentRows("mr-d")).toHaveLength(0);
    expect(await removals("mr-d")).toHaveLength(1);
  });

  it("чужий і гість отримують 404, нічого не змінюється; без причини 400; невідомий користувач 404", async () => {
    await publishProfile("mr-a");
    await addPayment("mr-a", 500);
    state.admin = null;
    expect((await remove("mr-a")).status).toBe(404);
    expect((await lift("mr-a")).status).toBe(404);
    expect((await getProfile("mr-a"))?.published).toBe(true);
    expect(await removals("mr-a")).toHaveLength(0);
    state.admin = { id: "mr-adm-1", email: "boss@example.com" };
    expect((await remove("mr-a", { reason: "коротко" })).status).toBe(400);
    expect((await remove("mr-nobody")).status).toBe(404);
  });

  it("потрібен код TOTP: без нього і з чужим 403 і нічого не змінюється, з правильним знімає", async () => {
    process.env.ADMIN_TOTP_SECRET = SECRET;
    await publishProfile("mr-a");
    await addPayment("mr-a", 500);
    expect((await remove("mr-a")).status).toBe(403);
    expect((await remove("mr-a", { reason: REASON, totp: "000000" })).status).toBe(403);
    expect((await getProfile("mr-a"))?.published).toBe(true);
    expect(await removals("mr-a")).toHaveLength(0);
    expect((await remove("mr-a", { reason: REASON, totp: await code() })).status).toBe(200);
    expect(await removals("mr-a")).toHaveLength(1);
  });

  it("список показує платників і знятих: сума, рівень, публікацію й блок", async () => {
    await publishProfile("mr-a");
    await publishProfile("mr-b");
    await addPayment("mr-a", 500);
    await addPayment("mr-b", 200);
    await remove("mr-a");
    const people = await listPlacementPeople();
    expect(people.map((person) => person.id).sort()).toEqual(["mr-a", "mr-b"]);
    expect(people.find((person) => person.id === "mr-a")).toMatchObject({ published: false, total: 0, tier: 1, removal: { refunded: 500, reason: REASON } });
    expect(people.find((person) => person.id === "mr-b")).toMatchObject({ published: true, total: 200, removal: null });
  });
});

describe("блок публікації", () => {
  it("знятий не публікується (403 з поясненням), але зберігає чернетку", async () => {
    await publishProfile("mr-a");
    await remove("mr-a");
    const refused = await save("mr-a", true);
    expect(refused.status).toBe(403);
    expect(((await refused.json()) as { detail: string }).detail).toBe("Розміщення знято модерацією. Напишіть у підтримку.");
    expect((await getProfile("mr-a"))?.published).toBe(false);
    expect((await save("mr-a", false)).status).toBe(200);
  });

  it("після зняття блоку публікація дозволена, але рівень не повертається і профіль сам не публікується", async () => {
    await publishProfile("mr-a");
    await addPayment("mr-a", 500);
    await remove("mr-a");
    expect((await lift("mr-a")).status).toBe(200);
    expect((await lift("mr-a")).status).toBe(404);
    expect((await removals("mr-a"))[0].liftedAt).not.toBeNull();
    expect((await getProfile("mr-a"))?.published).toBe(false);
    expect((await getPlacement("mr-a")).total).toBe(0);
    expect((await save("mr-a", true)).status).toBe(200);
    expect((await getProfile("mr-a"))?.published).toBe(true);
  });

  it("людина без блоку публікується як раніше", async () => {
    await publishProfile("mr-b", { published: false });
    expect((await save("mr-b", true)).status).toBe(200);
  });
});

it("банківське повернення між читанням і пакетом зняття не створює другого відрахування", async () => {
  const payer = "mr-a";
  const invoiceId = "reversal-wins";
  await createPlacementInvoice({ id: "pin_reversal_wins", userId: payer, invoiceId, amount: 100, offerVersion: LEGAL_VERSIONS.offer, offerAcceptedAt: 900 }, 1_000);
  await applyInvoiceStatus({ invoiceId, status: "success", amount: 10_000, modifiedDate: "2026-12-01T10:00:00Z" }, 2_000);
  const binding = globalThis as { __TEST_D1?: D1Database };
  let passedRemovalBatch = false;
  binding.__TEST_D1 = new Proxy(ctx.db, {
    get: (target, key) => {
      if (key === "batch") {
        return async (statements: D1PreparedStatement[]) => {
          binding.__TEST_D1 = target;
          await applyInvoiceStatus({ invoiceId, status: "reversed", amount: 10_000, finalAmount: 0, modifiedDate: "2026-12-01T10:00:01Z" }, 3_000);
          passedRemovalBatch = true;
          return target.batch(statements);
        };
      }
      const value: unknown = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const admin = { adminEmail: "admin@example.test", adminUserId: "test-admin" };
  try {
    expect(await removeFromMap({ userId: payer, reason: REASON, ...admin })).toEqual({ kind: "removed", refunded: 0 });
  } finally {
    binding.__TEST_D1 = ctx.db;
  }
  expect(passedRemovalBatch).toBe(true);
  expect(await paymentRows(payer)).toEqual([]);
  expect((await removals(payer))[0]).toMatchObject({ refunded: 0 });
});

it("оплату, проведену після зняття, можна повернути навіть якщо звірка почалася раніше", async () => {
  const payer = "mr-b";
  const invoiceId = "later-placement-payment";
  await addPayment(payer, 100);
  await removeFromMap({ userId: payer, reason: REASON, adminEmail: "admin@example.test", adminUserId: "test-admin" });
  await createPlacementInvoice({ id: "pin_later_placement_payment", userId: payer, invoiceId, amount: 100, offerVersion: LEGAL_VERSIONS.offer, offerAcceptedAt: 900 }, 1_000);
  await applyInvoiceStatus({ invoiceId, status: "success", amount: 10_000, modifiedDate: "2026-12-01T10:00:00Z" }, 2_000);
  await applyInvoiceStatus({ invoiceId, status: "reversed", amount: 10_000, finalAmount: 0, modifiedDate: "2026-12-01T10:00:01Z" }, 3_000);
  expect((await getPlacement(payer)).total).toBe(0);
  expect((await paymentRows(payer)).some((row) => row.id === "pay_mono_" + invoiceId)).toBe(false);
});
