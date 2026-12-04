import { and, count, desc, eq, isNull, or, sql } from "drizzle-orm";
import {
  deals, feeInvoices, managedPerformers, mapRemovals, payments, profiles, requests, responses, users,
} from "@/db/schema";
import { encodeAdminUsersCursor } from "@/lib/admin/users";
import type { AdminUsersTypes } from "@/lib/admin/users.types";
import { performerIdOf } from "@/lib/deals/parties";
import { bankPlacement, organicActiveUser, successfulFee } from "./admin-stats";
import { getDb } from "./db";
import { performerStatsOf } from "./stats-repo";

const USER_PAGE_SIZE = 30;

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

const stateWhere = (filter: AdminUsersTypes.Filter) => {
  if (filter === "hidden") return sql`${mapRemovals.id} is not null`;
  if (filter === "published") return and(sql`${mapRemovals.id} is null`, eq(profiles.published, true));
  if (filter === "unpublished") return and(sql`${mapRemovals.id} is null`, sql`${profiles.published} is not 1`);
  return undefined;
};

export const listAdminUsers = async (before: AdminUsersTypes.Cursor | null, query: AdminUsersTypes.Query = { filter: "all", q: "" }): Promise<AdminUsersTypes.Page> => {
  const term = query.q.trim().slice(0, 80);
  const pattern = `%${escapeLike(term)}%`;
  const search = term ? or(sql`${users.displayName} like ${pattern} escape '\\'`, sql`${users.email} like ${pattern} escape '\\'`) : undefined;
  const rows = await getDb().select({
    id: users.id, name: users.displayName, registeredAt: users.createdAt, published: profiles.published,
    hidden: sql<boolean>`${mapRemovals.id} is not null`.mapWith(Boolean), hiddenReason: mapRemovals.reason,
  })
    .from(users)
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
    .leftJoin(mapRemovals, and(eq(mapRemovals.userId, users.id), isNull(mapRemovals.liftedAt)))
    .where(and(organicActiveUser, stateWhere(query.filter), search, before ? sql`(${users.createdAt}, ${users.id}) < (${before.at}, ${before.id})` : undefined))
    .orderBy(desc(users.createdAt), desc(users.id))
    .limit(USER_PAGE_SIZE + 1);
  const items = rows.slice(0, USER_PAGE_SIZE);
  return { items, next: rows.length > USER_PAGE_SIZE ? encodeAdminUsersCursor(items[items.length - 1]) : null };
};

export const getAdminUser = async (id: string) => {
  if (id.startsWith("demo-")) return null;
  const [user] = await getDb().select({
    id: users.id, name: users.displayName, email: users.email, createdAt: users.createdAt, lastLoginAt: users.lastLoginAt, deletedAt: users.deletedAt,
    profileName: profiles.name, published: profiles.published,
    managed: sql<boolean>`${managedPerformers.userId} is not null`.mapWith(Boolean),
  }).from(users)
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
    .where(eq(users.id, id)).limit(1);
  return user ?? null;
};

export const userDeals = (id: string) => or(eq(deals.ownerUserId, id), eq(deals.performerId, performerIdOf(id)));

export const getAdminUserMetrics = async (id: string) => {
  const db = getDb();
  const [[requestCount, responseCount, dealCount, placements, fees], performer] = await Promise.all([
    db.batch([
      db.select({ total: count() }).from(requests).where(eq(requests.userId, id)),
      db.select({ total: count() }).from(responses).where(eq(responses.performerUserId, id)),
      db.select({ total: count(), completed: sql<number>`count(*) filter (where ${deals.status} = 'completed')` }).from(deals).where(userDeals(id)),
      db.select({ total: count(), uah: sql<number>`coalesce(sum(${payments.amount}), 0)` }).from(payments).where(and(eq(payments.userId, id), bankPlacement)),
      db.select({ total: count(), kop: sql<number>`coalesce(sum(${feeInvoices.amount}), 0)` }).from(feeInvoices).where(and(eq(feeInvoices.userId, id), successfulFee)),
    ]),
    performerStatsOf(id),
  ]);
  return { requests: requestCount[0].total, responses: responseCount[0].total, deals: dealCount[0], placements: placements[0], fees: fees[0], performer };
};
