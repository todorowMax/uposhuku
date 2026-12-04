import { and, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { adminFactors, adminVerifiedSessions } from "@/db/schema";
import { matchTotp } from "@/lib/admin/totp";
import { openFactor, sealFactor } from "./admin-factor-box";
import { claimTotpCounter } from "./admin-money";
import { getDb } from "./db";
import { readVar } from "./env";
import { mailMode, sendAdminNotice } from "./mail";
import { overLimit } from "./rate-limit";

type Identity = { user: { id: string; email: string }; sessionId: string; owner: boolean; accessVersion: string };
const PENDING_TTL = 10 * 60_000;
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const randomSecret = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => alphabet[byte & 31]).join("");
const fail = () => new Error("Невірний або вже використаний код автентифікатора");
const rate = async (id: string) => {
  if (await overLimit("adminTotp", id, Date.now())) throw new Error("Забагато спроб. Спробуйте пізніше.");
};
export const factorStatus = async (identity: Identity) => {
  const [factor] = await getDb().select().from(adminFactors).where(eq(adminFactors.userId, identity.user.id)).limit(1);
  return { active: Boolean(factor?.active), legacy: !factor?.active && identity.owner && Boolean(readVar("ADMIN_TOTP_SECRET")) };
};

export const hasPersonalFactor = async (userId: string): Promise<boolean> => {
  const [factor] = await getDb().select({ active: adminFactors.active }).from(adminFactors).where(eq(adminFactors.userId, userId)).limit(1);
  return Boolean(factor?.active);
};

/** Одне використання кроку: умовне атомарне оновлення в D1. */
export const checkPersonalFactor = async (userId: string, code: unknown, now = Date.now()): Promise<string | false | null> => {
  const db = getDb();
  const [factor] = await db.select().from(adminFactors).where(eq(adminFactors.userId, userId)).limit(1);
  if (!factor?.active) return null;
  const counter = await matchTotp({ secret: await openFactor(factor.active, userId), code, now });
  if (counter === null) return false;
  const rows = await db.update(adminFactors).set({ lastCounter: counter }).where(and(eq(adminFactors.userId, userId), eq(adminFactors.active, factor.active), or(isNull(adminFactors.lastCounter), lt(adminFactors.lastCounter, counter)))).returning({ userId: adminFactors.userId });
  return rows.length === 1 ? factor.active : false;
};

export const verifyAdminFactor = async (identity: Identity, code: unknown): Promise<void> => {
  await rate(identity.user.id);
  const personal = await checkPersonalFactor(identity.user.id, code);
  if (personal === false) throw fail();
  if (personal === null) {
    const legacy = identity.owner ? readVar("ADMIN_TOTP_SECRET") : undefined;
    if (!legacy) throw fail();
    const now = Date.now();
    const counter = await matchTotp({ secret: legacy, code, now });
    if (counter === null || !(await claimTotpCounter(identity.user.id, counter, now))) throw fail();
  }
  const grant = { userId: identity.user.id, verifiedAt: Date.now(), accessVersion: identity.accessVersion, factorVersion: personal || "legacy" };
  await getDb().insert(adminVerifiedSessions).values({ sessionId: identity.sessionId, ...grant }).onConflictDoUpdate({ target: adminVerifiedSessions.sessionId, set: grant });
};

export const beginFactorEnrollment = async (identity: Identity, oldCode: unknown): Promise<string> => {
  await rate(identity.user.id);
  const status = await factorStatus(identity);
  if (status.active || status.legacy) {
    const personal = await checkPersonalFactor(identity.user.id, oldCode);
    if (typeof personal !== "string") {
      if (personal === false || !status.legacy) throw fail();
      const now = Date.now();
      const counter = await matchTotp({ secret: readVar("ADMIN_TOTP_SECRET")!, code: oldCode, now });
      if (counter === null || !(await claimTotpCounter(identity.user.id, counter, now))) throw fail();
    }
  }
  const secret = randomSecret();
  const pending = await sealFactor(secret, `${identity.user.id}:${identity.accessVersion}`);
  const now = Date.now();
  await getDb().insert(adminFactors).values({ userId: identity.user.id, pending, pendingSession: identity.sessionId, pendingExpiresAt: now + PENDING_TTL, updatedAt: now }).onConflictDoUpdate({ target: adminFactors.userId, set: { pending, pendingSession: identity.sessionId, pendingExpiresAt: now + PENDING_TTL, updatedAt: now } });
  return secret;
};

export const confirmFactorEnrollment = async (identity: Identity, code: unknown): Promise<{ notificationSent: boolean }> => {
  await rate(identity.user.id);
  const db = getDb();
  const now = Date.now();
  const [factor] = await db.select().from(adminFactors).where(eq(adminFactors.userId, identity.user.id)).limit(1);
  if (!factor?.pending || factor.pendingSession !== identity.sessionId || !factor.pendingExpiresAt || factor.pendingExpiresAt <= now) throw fail();
  const secret = await openFactor(factor.pending, `${identity.user.id}:${identity.accessVersion}`);
  const counter = await matchTotp({ secret, code, now });
  if (counter === null) throw fail();
  const active = await sealFactor(secret, identity.user.id);
  const stillInvited = identity.owner ? sql`1` : sql`exists (select 1 from admin_invites where email = ${identity.user.email.trim().toLowerCase()} and id = ${identity.accessVersion})`;
  const rows = await db.update(adminFactors).set({ active, pending: null, pendingSession: null, pendingExpiresAt: null, lastCounter: counter, updatedAt: now }).where(and(eq(adminFactors.userId, identity.user.id), eq(adminFactors.pending, factor.pending), eq(adminFactors.pendingSession, identity.sessionId), gt(adminFactors.pendingExpiresAt, now), stillInvited)).returning({ userId: adminFactors.userId });
  if (rows.length !== 1) throw fail();
  await db.delete(adminVerifiedSessions).where(eq(adminVerifiedSessions.userId, identity.user.id));
  await db.insert(adminVerifiedSessions).values({ sessionId: identity.sessionId, userId: identity.user.id, verifiedAt: now, accessVersion: identity.accessVersion, factorVersion: active });
  try {
    if (mailMode() !== "resend" || !readVar("RESEND_API_KEY")) return { notificationSent: false };
    await sendAdminNotice([identity.user.email], "Змінено автентифікатор Findlyfy", "Для вашого доступу до адмінки підключено або змінено автентифікатор. Якщо це були не ви, зверніться до власника сервісу.");
    return { notificationSent: true };
  } catch {
    return { notificationSent: false };
  }
};
