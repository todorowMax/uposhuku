import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { adminFactors, adminInvites, adminVerifiedSessions, sessions } from "@/db/schema";
import { getDb } from "@/lib/server/db";
import { makeUser, useTestD1 } from "../helpers/d1";

const auth = vi.hoisted(() => ({ getSessionUser: vi.fn(), getSessionId: vi.fn(), devCode: () => ({ private: true }) }));
vi.mock("@/lib/server/auth", () => auth);
vi.mock("@/lib/server/mail", () => ({ mailMode: () => "live" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: "admin.example.com" }) }));
import { getAdmin, getAdminIdentity } from "@/lib/server/admin";
import { GET as getAdminAccess, POST as changeAdminAccess } from "@/app/api/admin/access/route";
let ctx: Awaited<ReturnType<typeof useTestD1>>;
const user = { id: "access-test", email: "access@example.com", name: null, via: "google" as const };
beforeAll(async () => {
  process.env.DEPLOY_ENV = "production";
  process.env.ADMIN_HOSTS = "admin.example.com";
  ctx = await useTestD1(); await makeUser(ctx.db, user.id, { email: user.email });
  auth.getSessionUser.mockResolvedValue(user); auth.getSessionId.mockResolvedValue("access-session");
  await getDb().insert(sessions).values({ id: "access-session", userId: user.id, via: "google", createdAt: 1, expiresAt: 9999999999999, lastSeenAt: 1 });
});
afterAll(async () => { delete process.env.DEPLOY_ENV; delete process.env.ADMIN_HOSTS; delete process.env.ADMIN_EMAILS; await ctx.close(); });

describe("admin session boundaries", () => {
  it("requires a live invite and a grant for this session, invitation version and current factor", async () => {
    expect(await getAdminIdentity()).toBeNull();
    await getDb().insert(adminInvites).values({ email: user.email, id: "invite-1", createdBy: "owner", createdAt: 1 });
    expect(await getAdminIdentity()).not.toBeNull();
    expect(await getAdmin()).toBeNull();
    await getDb().insert(adminFactors).values({ userId: user.id, active: "encrypted-1", updatedAt: 1 });
    await getDb().insert(adminVerifiedSessions).values({ sessionId: "access-session", userId: user.id, verifiedAt: 1, accessVersion: "invite-1", factorVersion: "encrypted-1" });
    expect(await getAdmin()).toEqual(user);
    expect((await getAdminAccess()).status).toBe(404);
    expect((await changeAdminAccess(new Request("https://admin.example.com/api/admin/access", { method: "POST", headers: { origin: "https://evil.example.com", "content-type": "application/json" }, body: "{}" }))).status).toBe(403);
    await getDb().update(adminFactors).set({ active: "encrypted-2" }).where(eq(adminFactors.userId, user.id));
    expect(await getAdmin()).toBeNull();
    await getDb().update(adminFactors).set({ active: "encrypted-1" }).where(eq(adminFactors.userId, user.id));
    await getDb().delete(adminInvites).where(eq(adminInvites.email, user.email));
    expect(await getAdmin()).toBeNull();
    await getDb().insert(adminInvites).values({ email: user.email, id: "invite-2", createdBy: "owner", createdAt: 2 });
    expect(await getAdmin()).toBeNull();
  });
});
