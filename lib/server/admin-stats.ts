import { and, count, desc, eq, gt, gte, isNull, notLike, sql } from "drizzle-orm";
import { conversations, feeInvoices, managedPerformers, payments, profiles, users } from "@/db/schema";
import { getDb } from "./db";

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

export const getAdminStats = async (now = Date.now()) => {
  const db = getDb();
  const since = now - MONTH_MS;
  const organicUser = and(isNull(managedPerformers.userId), notLike(users.id, "demo-%"));
  const [accounts, published, placements, fees, team, teamChats, recentUsers] = await db.batch([
    db.select({ total: count(), recent: sql<number>`coalesce(sum(${users.createdAt} >= ${since}), 0)` })
      .from(users).leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
      .where(and(organicUser, isNull(users.deletedAt))),
    db.select({ total: count() }).from(profiles)
      .innerJoin(users, eq(users.id, profiles.userId))
      .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
      .where(and(organicUser, isNull(users.deletedAt), eq(profiles.published, true))),
    db.select({ total: count(), uah: sql<number>`coalesce(sum(${payments.amount}), 0)` }).from(payments)
      .innerJoin(users, eq(users.id, payments.userId))
      .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
      .where(and(organicUser, gte(payments.createdAt, since), gt(payments.amount, 0), sql`substr(${payments.id}, 1, 9) = 'pay_mono_'`)),
    db.select({ total: count(), kop: sql<number>`coalesce(sum(${feeInvoices.amount}), 0)` }).from(feeInvoices)
      .innerJoin(users, eq(users.id, feeInvoices.userId))
      .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
      .where(and(organicUser, eq(feeInvoices.status, "success"), gte(feeInvoices.paidAt, since))),
    db.select({ total: count(), published: sql<number>`coalesce(sum(${profiles.published} = 1), 0)` }).from(managedPerformers)
      .leftJoin(profiles, eq(profiles.userId, managedPerformers.userId)),
    db.select({ total: count() }).from(conversations)
      .innerJoin(managedPerformers, eq(managedPerformers.userId, conversations.performerUserId)),
    db.select({
      id: users.id,
      name: users.displayName,
      registeredAt: users.createdAt,
      published: profiles.published,
      placementUah: sql<number>`coalesce((
        select sum(${payments.amount}) from ${payments}
        where ${payments.userId} = ${users.id} and ${payments.amount} > 0
          and substr(${payments.id}, 1, 9) = 'pay_mono_' and ${payments.createdAt} >= ${since}
      ), 0)`,
    }).from(users)
      .leftJoin(profiles, eq(profiles.userId, users.id))
      .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
      .where(and(organicUser, isNull(users.deletedAt), gte(users.createdAt, since)))
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(30),
  ]);
  return { accounts: accounts[0], published: published[0], placements: placements[0], fees: fees[0], team: team[0], teamChats: teamChats[0], recentUsers };
};
