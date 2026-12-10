// Права замовника: знімок по діях (permissionsFor), ворота дії (permissionGate) і GET /api/me/permissions.
// Матриця: прапорець phone_verify вимкнений/увімкнений × номер є/немає × борг комісії є/немає. D1 справжній (miniflare).

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ user: null as { id: string; email: string; name: string | null } | null }));
vi.mock("@/lib/server/auth", async () => ({ ...(await vi.importActual<Record<string, unknown>>("@/lib/server/auth")), getSessionUser: async () => session.user }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { GET } from "@/app/api/me/permissions/route";
import { feeEntries } from "@/db/schema";
import { ACTIONS, isAction } from "@/lib/permissions/types";
import { getDb } from "@/lib/server/db";
import { bindPhone } from "@/lib/server/phone-repo";
import { permissionGate, permissionsFor } from "@/lib/server/permissions";
import { makeUser, useTestD1 } from "../helpers/d1";

const DAY = 24 * 60 * 60 * 1000;
const PEOPLE = ["pm-plain", "pm-phone", "pm-debt", "pm-both"];
const person = (id: string) => ({ id, email: `${id}@example.com` });
const PHONE_ACTIONS = ACTIONS.filter((action) => action !== "request.create");

let ctx: Awaited<ReturnType<typeof useTestD1>>;
beforeAll(async () => {
  ctx = await useTestD1();
  for (const id of PEOPLE) await makeUser(ctx.db, id);
  for (const id of ["pm-debt", "pm-both"]) {
    await getDb().insert(feeEntries).values({ id: `old-${id}`, userId: id, kind: "accrual", amount: 5000, dealId: `d-${id}`, stageId: "s1", createdBy: "system", createdAt: Date.now() - 200 * DAY });
  }
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  process.env.PHONE_HASH_KEY = "perm-key";
  process.env.MONOBANK_TOKEN = "test-token";
  process.env.FEE_RESTRICT_MODE = "on";
  process.env.PHONE_VERIFY_MODE = "on";
  await bindPhone("pm-phone", "+380509990001");
  await bindPhone("pm-both", "+380509990002");
});
afterEach(() => {
  for (const name of ["PHONE_HASH_KEY", "MONOBANK_TOKEN", "FEE_RESTRICT_MODE", "PHONE_VERIFY_MODE"]) delete process.env[name];
});

describe("права по діях", () => {
  it("прапорець увімкнений, номера немає: усе, що вимагає номер, закрите причиною phone_required; публікація відкрита", async () => {
    const { actions, phone } = await permissionsFor(person("pm-plain"));
    expect(actions["request.create"]).toEqual({ allowed: true });
    for (const action of PHONE_ACTIONS) expect(actions[action], action).toEqual({ allowed: false, reason: "phone_required" });
    expect(phone).toEqual({ verified: false, mask: null });
  });

  it("номер є: усе дозволено, у відповіді маска", async () => {
    const { actions, phone } = await permissionsFor(person("pm-phone"));
    for (const action of ACTIONS) expect(actions[action], action).toEqual({ allowed: true });
    expect(phone.verified).toBe(true);
    expect(phone.mask).toBeTruthy();
  });

  it("прапорець вимкнений: номера немає, але все дозволено", async () => {
    delete process.env.PHONE_VERIFY_MODE;
    const { actions } = await permissionsFor(person("pm-plain"));
    for (const action of ACTIONS) expect(actions[action], action).toEqual({ allowed: true });
  });

  it("борг без номера: дії з боргом дають fee_overdue (борг іде першим), решта phone_required", async () => {
    const { actions } = await permissionsFor(person("pm-debt"));
    for (const action of ["request.create", "conversation.create", "deal.propose", "deal.accept"] as const) expect(actions[action], action).toEqual({ allowed: false, reason: "fee_overdue" });
    for (const action of ["request.responses.read", "request.responses.update", "conversation.messages.read", "conversation.messages.send"] as const) expect(actions[action], action).toEqual({ allowed: false, reason: "phone_required" });
  });

  it("борг з номером: закриті лише дії з боргом; читати відгуки й писати в наявній розмові можна", async () => {
    const { actions } = await permissionsFor(person("pm-both"));
    expect(actions["request.create"]).toEqual({ allowed: false, reason: "fee_overdue" });
    expect(actions["conversation.create"]).toEqual({ allowed: false, reason: "fee_overdue" });
    expect(actions["request.responses.read"]).toEqual({ allowed: true });
    expect(actions["conversation.messages.send"]).toEqual({ allowed: true });
  });

  it("permissionGate: 409 phone_required лише для замовника й дій із номером", async () => {
    const refused = await permissionGate(person("pm-plain"), "request.responses.read");
    expect(refused?.status).toBe(409);
    expect(((await refused?.json()) as { code: string }).code).toBe("phone_required");
    expect(await permissionGate(person("pm-plain"), "request.create")).toBeNull();
    expect(await permissionGate(person("pm-plain"), "conversation.messages.send", "performer")).toBeNull();
    expect(await permissionGate(person("pm-phone"), "request.responses.read")).toBeNull();
  });

  it("isAction відрізняє наші дії від чужих рядків", () => {
    expect(isAction("deal.accept")).toBe(true);
    expect(isAction("deal.destroy")).toBe(false);
    expect(isAction(7)).toBe(false);
  });
});

describe("GET /api/me/permissions", () => {
  it("без входу 401", async () => {
    session.user = null;
    expect((await GET()).status).toBe(401);
  });

  it("віддає усі дії й стан телефона, без кешу", async () => {
    session.user = { ...person("pm-plain"), name: null };
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as { actions: Record<string, { allowed: boolean; reason?: string }>; phone: { verified: boolean } };
    expect(Object.keys(body.actions).sort()).toEqual([...ACTIONS].sort());
    expect(body.actions["request.responses.read"]).toEqual({ allowed: false, reason: "phone_required" });
    expect(body.phone.verified).toBe(false);
  });
});
