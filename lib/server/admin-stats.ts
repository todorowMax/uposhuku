import { and, count, eq, gt, isNull, notLike, sql } from "drizzle-orm";
import { conversations, feeInvoices, managedPerformers, payments, profiles, users } from "@/db/schema";
import { getDb } from "./db";

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

export const organicUser = and(isNull(managedPerformers.userId), notLike(users.id, "demo-%"));
export const organicActiveUser = and(organicUser, isNull(users.deletedAt));
export const bankPlacement = and(gt(payments.amount, 0), sql`substr(${payments.id}, 1, 9) = 'pay_mono_'`);
export const successfulFee = eq(feeInvoices.status, "success");

export const getAdminStats = async (now = Date.now()) => {
  const db = getDb();
  const since = now - MONTH_MS;
  const [accounts, published, placements, fees, team, teamChats] = await db.batch([
    db.select({ total: count(), recent: sql<number>`count(*) filter (where ${users.createdAt} >= ${since})` })
      .from(users).leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
      .where(organicActiveUser),
    db.select({ total: count() }).from(profiles)
      .innerJoin(users, eq(users.id, profiles.userId))
      .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
      .where(and(organicActiveUser, eq(profiles.published, true))),
    db.select({
      total: count(), uah: sql<number>`coalesce(sum(${payments.amount}), 0)`,
      recent: sql<number>`count(*) filter (where ${payments.createdAt} >= ${since})`,
      recentUah: sql<number>`coalesce(sum(${payments.amount}) filter (where ${payments.createdAt} >= ${since}), 0)`,
    }).from(payments)
      .innerJoin(users, eq(users.id, payments.userId))
      .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
      .where(and(organicUser, bankPlacement)),
    db.select({
      total: count(), kop: sql<number>`coalesce(sum(${feeInvoices.amount}), 0)`,
      recent: sql<number>`count(*) filter (where ${feeInvoices.paidAt} >= ${since})`,
      recentKop: sql<number>`coalesce(sum(${feeInvoices.amount}) filter (where ${feeInvoices.paidAt} >= ${since}), 0)`,
    }).from(feeInvoices)
      .innerJoin(users, eq(users.id, feeInvoices.userId))
      .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
      .where(and(organicUser, successfulFee)),
    db.select({ total: count(), published: sql<number>`coalesce(sum(${profiles.published} = 1), 0)` }).from(managedPerformers)
      .leftJoin(profiles, eq(profiles.userId, managedPerformers.userId)),
    db.select({ total: count() }).from(conversations)
      .innerJoin(managedPerformers, eq(managedPerformers.userId, conversations.performerUserId)),
  ]);
  return { accounts: accounts[0], published: published[0], placements: placements[0], fees: fees[0], team: team[0], teamChats: teamChats[0] };
};
