import { and, eq, exists, isNotNull, isNull, notExists, notLike, or, sql } from "drizzle-orm";
import { managedPerformers, mapRemovals, placementGrants, profiles, profileTags, projects, projectTags, users } from "@/db/schema";
import { CITIES } from "@/lib/map/cities";
import type { PaidTier } from "@/lib/placement/pricing";
import { missingForPublish, PROFILE_LIMITS } from "@/lib/profile/types";
import { getDb } from "./db";
import { getLatestGrant, latestGrantId } from "./placement-grant-state";
import { getProfile } from "./profile-repo";

const signedIn = or(isNotNull(users.emailVerifiedAt), isNotNull(users.lastLoginAt));
const liveAccount = and(isNull(users.deletedAt), notLike(users.id, "demo-%"));

export const placementCandidate = and(liveAccount, signedIn);

export const changePlacementGrant = async (input: {
  userId: string;
  actorUserId: string;
  tier: PaidTier | null;
  reason: string;
  expectedId: number;
}, now = Date.now()) => {
  const { userId, actorUserId, tier, reason, expectedId } = input;
  const db = getDb();
  const managed = db.select({ id: managedPerformers.userId }).from(managedPerformers).where(eq(managedPerformers.userId, users.id));
  const blocked = db.select({ id: mapRemovals.id }).from(mapRemovals).where(and(eq(mapRemovals.userId, users.id), isNull(mapRemovals.liftedAt)));
  const account = and(eq(users.id, userId), placementCandidate, notExists(managed), notExists(blocked));
  const [[candidate], previous, profile] = await Promise.all([
    db.select({ id: users.id }).from(users).where(account),
    getLatestGrant(userId),
    tier === null ? null : getProfile(userId),
  ]);
  if (!candidate) return { kind: "ineligible" } as const;
  if ((previous?.id ?? 0) !== expectedId || (previous?.tier ?? null) === tier) return { kind: "conflict" } as const;
  if (tier !== null) {
    if (!profile) return { kind: "incomplete", missing: ["профіль"] } as const;
    const missing = missingForPublish(profile);
    if (profile.cityId && !CITIES.some((city) => city.id === profile.cityId)) missing.push("місто зі списку");
    if (missing.length > 0) return { kind: "incomplete", missing } as const;
  }

  const operationId = crypto.randomUUID();
  // Теги можуть змінитися після читання профілю навіть у ту саму мілісекунду.
  const enoughTags = sql`(select count(*) from (
    select ${profileTags.tagId} from ${profileTags}
    where ${profileTags.userId} = ${profiles.userId} and ${profileTags.source} <> 'hidden'
    union
    select ${projectTags.tagId} from ${projectTags}
    join ${projects} on ${projects.id} = ${projectTags.projectId}
    where ${projects.userId} = ${profiles.userId} and ${projectTags.source} <> 'hidden'
  )) >= ${PROFILE_LIMITS.minTags}`;
  const currentProfile = profile ? db.select({ id: profiles.userId }).from(profiles).where(and(
    eq(profiles.userId, users.id), eq(profiles.updatedAt, Date.parse(profile.updatedAt)),
    eq(profiles.name, profile.name), eq(profiles.specialty, profile.specialty), eq(profiles.cityId, profile.cityId),
    enoughTags,
  )) : null;
  const event = db.insert(placementGrants).select(
    db.select({
      id: sql<null>`null`.as("id"),
      operationId: sql<string>`${operationId}`.as("operation_id"),
      userId: users.id,
      tier: sql<PaidTier | null>`${tier}`.as("tier"),
      reason: sql<string>`${reason}`.as("reason"),
      actorUserId: sql<string>`${actorUserId}`.as("actor_user_id"),
      createdAt: sql<number>`${now}`.as("created_at"),
    }).from(users).where(and(account, eq(latestGrantId(users.id), expectedId), currentProfile ? exists(currentProfile) : undefined)),
  ).returning({ id: placementGrants.id });

  // Публікуємо лише після успішного запису саме цієї події в тому самому пакеті.
  const recorded = db.select({ id: placementGrants.id }).from(placementGrants).where(eq(placementGrants.operationId, operationId));
  const publish = db.update(profiles).set({ published: true, updatedAt: now })
    .where(and(eq(profiles.userId, userId), eq(profiles.published, false), exists(recorded)));
  const [rows] = tier !== null ? await db.batch([event, publish]) : [await event];
  return rows.length > 0 ? { kind: "saved" } as const : { kind: "conflict" } as const;
};
