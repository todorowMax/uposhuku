// Спільна перевірка хоста, пошти, методу входу та підтвердження другого фактора.
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import type { SessionUser } from "@/lib/auth/types";
import { adminFactors, adminInvites, adminVerifiedSessions } from "@/db/schema";
import { adminHostAllowed, isAdmin, parseAdminEmails, parseAdminHosts } from "@/lib/admin/access";
import { devCode, getSessionId, getSessionUser } from "./auth";
import { getDb } from "./db";
import { readVar } from "./env";
import { mailMode } from "./mail";

export const adminPolicy = () => ({
  emails: parseAdminEmails(readVar("ADMIN_EMAILS")),
  openLogin: mailMode() === "dev" && !devCode().private,
  allowDevLogin: readVar("ADMIN_DEV_LOGIN") === "1" && readVar("DEPLOY_ENV") !== "production",
});
export const isAdminOwner = (user: SessionUser) => adminPolicy().emails.includes(user.email.trim().toLowerCase());
const hostAllowed = async () => adminHostAllowed((await headers()).get("host"), { hosts: parseAdminHosts(readVar("ADMIN_HOSTS")), production: readVar("DEPLOY_ENV") === "production" });

/** Доступ для підтвердження фактора: не дає доступу до адмінських даних. */
export const getAdminIdentity = async (): Promise<{ user: SessionUser; sessionId: string; owner: boolean; accessVersion: string } | null> => {
  if (!(await hostAllowed())) return null;
  const user = await getSessionUser();
  const sessionId = user && await getSessionId();
  if (!user || !sessionId) return null;
  const policy = adminPolicy();
  const email = user.email.trim().toLowerCase();
  const owner = policy.emails.includes(email);
  let accessVersion = "owner";
  if (!owner) {
    const [invite] = await getDb().select({ id: adminInvites.id }).from(adminInvites).where(eq(adminInvites.email, email)).limit(1);
    if (!invite) return null;
    accessVersion = invite.id;
  }
  if (!isAdmin(user, { ...policy, emails: [email] })) return null;
  return { user, sessionId, owner, accessVersion };
};

export const getAdmin = async (): Promise<SessionUser | null> => {
  const identity = await getAdminIdentity();
  if (!identity) return null;
  const [verified] = await getDb().select().from(adminVerifiedSessions).where(eq(adminVerifiedSessions.sessionId, identity.sessionId)).limit(1);
  if (!verified || verified.userId !== identity.user.id || verified.accessVersion !== identity.accessVersion) return null;
  const [factor] = await getDb().select({ active: adminFactors.active }).from(adminFactors).where(eq(adminFactors.userId, identity.user.id)).limit(1);
  const version = factor?.active ?? (identity.owner && readVar("ADMIN_TOTP_SECRET") ? "legacy" : null);
  return version && verified.factorVersion === version ? identity.user : null;
};
