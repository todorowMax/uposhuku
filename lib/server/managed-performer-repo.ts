import { asc, eq } from "drizzle-orm";
import { managedPerformers, profiles, users } from "@/db/schema";
import type { Profile } from "@/lib/profile/types";
import { getDb } from "./db";
import { getManagedTier } from "./managed-performer-status";
import { getProfile, profileSaveStatements } from "./profile-repo";

type ManagedTier = typeof managedPerformers.$inferSelect["tier"];

export const listManagedPerformers = async () => getDb()
  .select({ userId: managedPerformers.userId, tier: managedPerformers.tier, name: profiles.name, published: profiles.published })
  .from(managedPerformers)
  .leftJoin(profiles, eq(managedPerformers.userId, profiles.userId))
  .orderBy(asc(managedPerformers.createdAt));

export const getManagedPerformer = async (userId: string) => {
  const tier = await getManagedTier(userId);
  return tier ? { userId, tier, profile: await getProfile(userId) } : null;
};

/** Усі залежні записи створюються разом. Обмеження 20 перевіряє тригер D1. */
export const createManagedPerformer = async (profile: Profile, tier: ManagedTier) => {
  const db = getDb();
  const userId = `team-${crypto.randomUUID()}`;
  const now = Date.now();
  await db.batch([
    db.insert(users).values({ id: userId, email: `${userId}@findlyfy.invalid`, displayName: profile.name, createdAt: now }),
    db.insert(managedPerformers).values({ userId, tier, createdAt: now }),
    ...await profileSaveStatements(db, userId, profile),
  ]);
  return userId;
};

export const saveManagedPerformer = async (userId: string, profile: Profile, tier: ManagedTier) => {
  if (!(await getManagedTier(userId))) return false;
  const db = getDb();
  await db.batch([
    db.update(managedPerformers).set({ tier }).where(eq(managedPerformers.userId, userId)),
    ...await profileSaveStatements(db, userId, profile),
  ]);
  return true;
};
