import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { adminFactors, adminInvites, adminVerifiedSessions, sessions } from "@/db/schema";
import { decodeBase32, totpCode } from "@/lib/admin/totp";
import { beginFactorEnrollment, checkPersonalFactor, confirmFactorEnrollment, verifyAdminFactor } from "@/lib/server/admin-factor";
import { getDb } from "@/lib/server/db";
import { makeUser, useTestD1 } from "../helpers/d1";

vi.mock("@/lib/server/mail", () => ({ sendAdminNotice: vi.fn(), mailMode: () => "test" }));
let ctx: Awaited<ReturnType<typeof useTestD1>>;
const id = { user: { id: "factor-test", email: "factor-test@example.com" }, sessionId: "factor-session-1", owner: false, accessVersion: "invitation-1" };
const now = 1_800_000_015_000;
const code = async (secret: string, time: number) => totpCode(decodeBase32(secret)!, Math.floor(time / 30_000));
beforeAll(async () => {
  process.env.ADMIN_FACTOR_KEY = btoa("a".repeat(32));
  ctx = await useTestD1();
  await makeUser(ctx.db, id.user.id);
  await getDb().insert(adminInvites).values({ email: id.user.email, id: id.accessVersion, createdBy: "owner", createdAt: now });
  for (const sessionId of [id.sessionId, "factor-session-2"]) await getDb().insert(sessions).values({ id: sessionId, userId: id.user.id, via: "google", createdAt: now, expiresAt: now + 900_000, lastSeenAt: now });
});
afterAll(async () => { vi.restoreAllMocks(); delete process.env.ADMIN_FACTOR_KEY; await ctx.close(); });

describe("personal admin authenticator", () => {
  it("binds setup to the initiating session, encrypts the secret, prevents replay and rotates only with the old factor", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    const secret = await beginFactorEnrollment(id, "");
    const [pending] = await getDb().select().from(adminFactors).where(eq(adminFactors.userId, id.user.id));
    expect(pending.pending).not.toContain(secret);
    await expect(confirmFactorEnrollment({ ...id, sessionId: "factor-session-2" }, await code(secret, now))).rejects.toThrow();
    await confirmFactorEnrollment(id, await code(secret, now));
    expect(await checkPersonalFactor(id.user.id, await code(secret, now), now)).toBe(false);
    const [grant] = await getDb().select().from(adminVerifiedSessions).where(eq(adminVerifiedSessions.sessionId, id.sessionId));
    expect(grant.accessVersion).toBe("invitation-1");
    clock.mockReturnValue(now + 30_000);
    await expect(beginFactorEnrollment(id, "000000")).rejects.toThrow();
    const next = await beginFactorEnrollment(id, await code(secret, now + 30_000));
    clock.mockReturnValue(now + 60_000);
    await verifyAdminFactor({ ...id, sessionId: "factor-session-2" }, await code(secret, now + 60_000));
    await confirmFactorEnrollment(id, await code(next, now + 60_000));
    const grants = await getDb().select().from(adminVerifiedSessions).where(eq(adminVerifiedSessions.userId, id.user.id));
    expect(grants.map(row => row.sessionId)).toEqual([id.sessionId]);
    clock.mockReturnValue(now + 90_000);
    expect(await checkPersonalFactor(id.user.id, await code(secret, now + 90_000), now + 90_000)).toBe(false);
    expect(typeof await checkPersonalFactor(id.user.id, await code(next, now + 90_000), now + 90_000)).toBe("string");
    clock.mockRestore();
  });
});
