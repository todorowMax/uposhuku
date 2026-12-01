// Сигнал «акаунт щойно створений» (підказка про Telegram): лише перший успішний вхід, поштою чи через Google.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => vi.fn());
vi.mock("next/headers", async () => (await import("../helpers/cookie-jar")).nextHeadersMock());
vi.mock("@/lib/server/mail", async () => ({ ...(await vi.importActual<Record<string, unknown>>("@/lib/server/mail")), sendLoginCode: sent }));
vi.mock("@/lib/telemetry/log", () => ({ logServer: vi.fn(), logServerError: vi.fn(), serverEvent: vi.fn() }));

import { eq } from "drizzle-orm";
import { users } from "@/db/schema";
import { getSessionUser, loginWithGoogle, startEmailLogin, verifyEmailLogin } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { ageCode, codeSentTo } from "../helpers/auth-flow";
import { cookieJar } from "../helpers/cookie-jar";
import { useTestD1 } from "../helpers/d1";

let ctx: Awaited<ReturnType<typeof useTestD1>>;
let counter = 0;
beforeAll(async () => {
  ctx = await useTestD1();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(() => {
  for (const key of ["DEPLOY_ENV", "MAIL_MODE", "RESEND_API_KEY", "DEV_LOGIN_CODE"]) delete process.env[key];
  process.env.RESEND_API_KEY = "test-key";
  process.env.AUTH_SECRET = "n".repeat(40);
  sent.mockReset();
  cookieJar.clear();
});

const fresh = () => {
  counter++;
  return { email: `new-${counter}@example.com`, googleId: `new-gid-${counter}`, ip: `10.7.0.${counter}` };
};
const byEmail = async (email: string, ip: string) => {
  await startEmailLogin(email, ip);
  return verifyEmailLogin(email, codeSentTo(sent, email), ip);
};
const byGoogle = (who: { email: string; googleId: string }) => loginWithGoogle({ ...who, name: null, picture: null });

describe("новий акаунт", () => {
  it("перший вхід поштою позначений і у відповіді, і в сесії; другий уже ні", async () => {
    const { email, ip } = fresh();
    expect((await byEmail(email, ip)).isNew).toBe(true);
    expect((await getSessionUser())?.isNew).toBe(true);
    expect(cookieJar.peek("vm_new_account")?.options).toMatchObject({ httpOnly: true, maxAge: 600 });

    cookieJar.clear();
    await ageCode(email);
    expect((await byEmail(email, ip)).isNew).toBeUndefined();
    expect((await getSessionUser())?.isNew).toBeUndefined();
  });

  it("перший вхід через Google позначений, другий уже ні, і вхід поштою після нього теж", async () => {
    const who = fresh();
    expect((await byGoogle(who)).isNew).toBe(true);
    expect((await getSessionUser())?.isNew).toBe(true);
    const [row] = await getDb().select().from(users).where(eq(users.email, who.email));
    expect(row.lastLoginAt).not.toBeNull();

    cookieJar.clear();
    expect((await byGoogle(who)).isNew).toBeUndefined();
    expect((await getSessionUser())?.isNew).toBeUndefined();
    cookieJar.clear();
    expect((await byEmail(who.email, who.ip)).isNew).toBeUndefined();
  });

  it("код надіслано, але перший вхід через Google: акаунт новий", async () => {
    const who = fresh();
    await startEmailLogin(who.email, who.ip);
    expect((await byGoogle(who)).isNew).toBe(true);
  });

  it("старий акаунт з одним входом через Google (без lastLoginAt) не новий", async () => {
    for (const login of [(who: ReturnType<typeof fresh>) => byGoogle(who), (who: ReturnType<typeof fresh>) => byEmail(who.email, who.ip)]) {
      const who = fresh();
      await getDb().insert(users).values({ id: crypto.randomUUID(), email: who.email, googleId: who.googleId, emailVerifiedAt: 1, createdAt: 1 });
      expect((await login(who)).isNew).toBeUndefined();
    }
  });

  it("позначка чужого акаунта в тому самому браузері не діє", async () => {
    const old = fresh();
    await byGoogle(old);
    cookieJar.clear();
    await byGoogle(fresh());
    const mark = cookieJar.peek("vm_new_account")!.value;
    await byGoogle(old);
    expect(cookieJar.peek("vm_new_account")!.value).toBe(mark);
    expect((await getSessionUser())?.isNew).toBeUndefined();
  });
});
