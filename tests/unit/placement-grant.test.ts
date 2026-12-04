import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { managedPerformers, payments, placementGrants, users } from "@/db/schema";

const auth = vi.hoisted(() => ({ admin: null as { id: string } | null }));
vi.mock("@/lib/server/admin", () => ({ getAdmin: async () => auth.admin }));
vi.mock("@/lib/server/realtime", () => ({ pushGlobal: vi.fn(), pushUser: vi.fn() }));

import { POST as GRANT } from "@/app/api/admin/placements/[userId]/grant/route";
import { POST as SEARCH } from "@/app/api/admin/placements/search/route";
import { decodeBase32, totpCode } from "@/lib/admin/totp";
import { getPublicPerformer } from "@/lib/performers/server";
import { deleteAccount } from "@/lib/server/account-delete";
import { listPlacementGrantHistory, searchPlacementPeople } from "@/lib/server/admin-placement-repo";
import { getDb } from "@/lib/server/db";
import { liftMapBlock, removeFromMap } from "@/lib/server/map-removal-repo";
import { applyInvoiceStatus, createPlacementInvoice } from "@/lib/server/placement-invoice-repo";
import { changePlacementGrant } from "@/lib/server/placement-grant-repo";
import { getLatestGrant } from "@/lib/server/placement-grant-state";
import { getPlacement, tiersByUser, tiersFor } from "@/lib/server/placement-repo";
import { pushGlobal, pushUser } from "@/lib/server/realtime";
import { getProfile, saveProfile } from "@/lib/server/profile-repo";
import type { PaidTier } from "@/lib/placement/pricing";
import { makeUser, useTestD1 } from "../helpers/d1";
import { ctxOf, jsonRequest, publishProfile } from "../helpers/route-fixtures";

const reason = "За рішенням адміністратора";
const actorUserId = "grant-admin";
let ctx: Awaited<ReturnType<typeof useTestD1>>;

beforeAll(async () => { ctx = await useTestD1(); });
afterAll(async () => { await ctx.close(); });

const register = async (id: string) => {
  await makeUser(ctx.db, id);
  await getDb().update(users).set({ emailVerifiedAt: 1 }).where(eq(users.id, id));
  return id;
};

const change = (userId: string, tier: PaidTier | null, expectedId = 0) =>
  changePlacementGrant({ userId, tier, expectedId, reason, actorUserId });

const remove = (userId: string) => removeFromMap({ userId, reason, adminUserId: actorUserId, adminEmail: "grant-admin@example.com" });

describe("ручне розміщення", () => {
  it("публікує заповнений профіль і змінює видимий рівень без проводки або зміни чужих цін", async () => {
    const id = await register("grant-new");
    const other = await register("grant-other");
    await publishProfile(id, { name: "Олена ТЕСТ", published: false });
    const before = await getPlacement(other);
    expect(await change(id, 4)).toMatchObject({ kind: "saved" });
    expect((await getProfile(id))?.published).toBe(true);
    expect(await getPlacement(id)).toMatchObject({ total: 0, tier: 4, paidTier: 1, grantedTier: 4, payments: [] });
    expect((await tiersByUser()).get(id)).toBe(4);
    expect((await tiersFor([id])).get(id)).toBe(4);
    expect((await getPublicPerformer(`me-${id}`))?.tier).toBe(4);
    expect((await getPlacement(other)).prices).toEqual(before.prices);

    const email = await searchPlacementPeople(" GRANT-NEW@EXAMPLE.COM ".trim());
    const name = await searchPlacementPeople("ена те");
    for (const result of [email, name]) {
      expect(result.people).toMatchObject([{ id, grantTier: 4, tier: 4, total: 0, bank: 0 }]);
    }
    expect(await getDb().select().from(payments).where(eq(payments.userId, id))).toEqual([]);
  });

  it("зараховує справжню доплату понад мінімум і повертається до ручного рівня після reversed", async () => {
    const id = await register("grant-bank");
    await publishProfile(id);
    expect(await change(id, 3)).toMatchObject({ kind: "saved" });
    await createPlacementInvoice({ id: "pin_grant", userId: id, invoiceId: "inv_grant", amount: 1500, offerVersion: "2026-12-02", offerAcceptedAt: 1 });
    await applyInvoiceStatus({ invoiceId: "inv_grant", amount: 150_000, status: "success", modifiedDate: "2026-12-02T10:00:00Z" });
    expect(await getPlacement(id)).toMatchObject({ total: 1500, tier: 5, paidTier: 5, grantedTier: 3 });
    expect((await searchPlacementPeople(id)).people[0]).toMatchObject({ total: 1500, bank: 1500, adjustments: 0 });
    await applyInvoiceStatus({ invoiceId: "inv_grant", amount: 150_000, finalAmount: 0, status: "reversed", modifiedDate: "2026-12-03T10:00:00Z" });
    expect(await getPlacement(id)).toMatchObject({ total: 0, tier: 3, paidTier: 1, grantedTier: 3, payments: [] });
    expect((await searchPlacementPeople(id)).people[0]).toMatchObject({ total: 0, bank: 0, adjustments: 0 });
  });

  it("приймає одну конкурентну зміну й не дає старій формі відкликати новий рівень", async () => {
    const id = await register("grant-cas");
    await publishProfile(id);
    const results = await Promise.all([change(id, 2), change(id, 6)]);
    expect(results.map(({ kind }) => kind).sort()).toEqual(["conflict", "saved"]);
    const first = await getLatestGrant(id);
    expect(first?.id).toBeGreaterThan(0);
    expect(await change(id, 5, first!.id)).toMatchObject({ kind: "saved" });
    expect(await change(id, null, first!.id)).toMatchObject({ kind: "conflict" });
    const current = await getLatestGrant(id);
    expect(await change(id, null, current!.id)).toMatchObject({ kind: "saved" });
    expect((await getPlacement(id)).tier).toBe(1);
    const { rows } = await listPlacementGrantHistory(id, null);
    expect(rows).toMatchObject([{ tier: null, actorUserId, reason }, { tier: 5 }, { tier: first!.tier }]);
  });

  it("відмовляє без профілю, з невідомим містом, незавершеним, командним або демо-акаунтом", async () => {
    const id = await register("grant-incomplete");
    expect(await change(id, 2)).toMatchObject({ kind: "incomplete", missing: ["профіль"] });
    const profile = await publishProfile(id, { published: false });
    await saveProfile(id, { ...profile, cityId: "unknown-city" });
    expect(await change(id, 2)).toMatchObject({ kind: "incomplete", missing: ["місто зі списку"] });
    expect((await getProfile(id))?.published).toBe(false);

    await makeUser(ctx.db, "grant-unverified");
    expect(await change("grant-unverified", 2)).toMatchObject({ kind: "ineligible" });
    const team = await register("grant-team");
    await getDb().insert(managedPerformers).values({ userId: team, tier: 3, createdAt: 1 });
    expect(await change(team, 2)).toMatchObject({ kind: "ineligible" });
    expect(await change(await register("demo-grant"), 2)).toMatchObject({ kind: "ineligible" });
    expect(await getDb().select().from(placementGrants).where(eq(placementGrants.userId, id))).toEqual([]);
  });

  it("знімає ручне розміщення при модерації або видаленні без відновлення після розблокування", async () => {
    const blocked = await register("grant-blocked");
    const deleted = await register("grant-deleted");
    for (const id of [blocked, deleted]) {
      await publishProfile(id);
      expect(await change(id, 4)).toMatchObject({ kind: "saved" });
    }
    expect(await remove(blocked)).toMatchObject({ kind: "removed", refunded: 0 });
    expect(await change(blocked, 5)).toMatchObject({ kind: "ineligible" });
    expect(await getLatestGrant(blocked)).toMatchObject({ tier: null, actorUserId, reason });
    await liftMapBlock(blocked, "grant-admin@example.com");
    expect(await getPlacement(blocked)).toMatchObject({ tier: 1, payments: [] });

    expect(await deleteAccount(deleted)).toMatchObject({ kind: "deleted" });
    expect(await change(deleted, 6)).toMatchObject({ kind: "ineligible" });
    expect(await getLatestGrant(deleted)).toMatchObject({ tier: null });
    expect(await getProfile(deleted)).toBeNull();
    expect((await tiersByUser()).has(deleted)).toBe(false);
  });

  it("закриває пошук і видачу для гостя", async () => {
    auth.admin = null;
    expect((await SEARCH(jsonRequest("POST", { query: "grant-new" }))).status).toBe(404);
    expect((await GRANT(jsonRequest("POST", { tier: 2, reason, expectedId: 0 }), ctxOf({ userId: "grant-new" }))).status).toBe(404);
  });

  it("вимагає TOTP для запису, оновлює карту після успіху і не приймає той самий код повторно", async () => {
    const id = await register("grant-route");
    await publishProfile(id, { published: false });
    auth.admin = { id: await register(actorUserId) };
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
    vi.stubEnv("ADMIN_TOTP_SECRET", secret);
    const post = (body: { tier: number; expectedId: number; totp?: string }) =>
      GRANT(jsonRequest("POST", { reason, ...body }), ctxOf({ userId: id }));
    try {
      expect((await post({ tier: 3, expectedId: 0 })).status).toBe(403);
      expect(await getLatestGrant(id)).toBeNull();
      const totp = await totpCode(decodeBase32(secret)!, Math.floor(Date.now() / 30_000) + 1);
      expect((await post({ tier: 3, expectedId: 0, totp })).status).toBe(200);
      expect(pushGlobal).toHaveBeenCalledWith({ t: "map" });
      expect(pushUser).toHaveBeenCalledWith(id, { t: "my-placement" });
      const event = await getLatestGrant(id);
      expect(event).toMatchObject({ tier: 3, actorUserId, reason });
      expect((await post({ tier: 4, expectedId: event!.id, totp })).status).toBe(403);
      expect((await getLatestGrant(id))?.tier).toBe(3);
    } finally {
      vi.unstubAllEnvs();
      auth.admin = null;
    }
  });

});
