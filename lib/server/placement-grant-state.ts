import { and, eq, isNotNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { placementGrants, users } from "@/db/schema";
import type { PaidTier } from "@/lib/placement/pricing";
import { getDb, type Db } from "./db";

const latest = alias(placementGrants, "latest_placement_grant");

/** Точний курсор останньої події, зокрема коли ручний рівень уже скасовано. */
export const latestGrantId = (userId: typeof users.id | typeof placementGrants.userId) =>
  sql<number>`coalesce((select max(${latest.id}) from ${placementGrants} as "latest_placement_grant" where ${latest.userId} = ${userId}), 0)`;

export const getLatestGrant = async (userId: string) => {
  const [grant] = await getDb().select().from(placementGrants)
    .where(and(eq(placementGrants.userId, userId), eq(placementGrants.id, latestGrantId(placementGrants.userId))));
  return grant ?? null;
};

export const activePlacementGrants = async (): Promise<Map<string, PaidTier>> => {
  const rows = await getDb().select({ userId: placementGrants.userId, tier: placementGrants.tier })
    .from(placementGrants)
    .where(and(eq(placementGrants.id, latestGrantId(placementGrants.userId)), isNotNull(placementGrants.tier)));
  return new Map(rows.map(({ userId, tier }) => [userId, tier as PaidTier]));
};

export const revokePlacementFor = (db: Db, input: { userId: string; actorUserId: string; reason: string; now: number }) =>
  db.insert(placementGrants).select(
    db.select({
      id: sql<null>`null`.as("id"),
      operationId: sql<string>`${crypto.randomUUID()}`.as("operation_id"),
      userId: users.id,
      tier: sql<null>`null`.as("tier"),
      reason: sql<string>`${input.reason}`.as("reason"),
      actorUserId: sql<string>`${input.actorUserId}`.as("actor_user_id"),
      createdAt: sql<number>`${input.now}`.as("created_at"),
    }).from(users)
      .innerJoin(placementGrants, eq(placementGrants.id, latestGrantId(users.id)))
      .where(and(eq(users.id, input.userId), isNotNull(placementGrants.tier))),
  );
