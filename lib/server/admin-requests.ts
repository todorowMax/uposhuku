// Запити в адмінці: список із пошуком і фільтрами, зведення, приховування й повернення.
// Прихований запит закритий (`status = closed`) і має `hidden_at`, тож усі вибірки «відкритих» його не бачать,
// а автор його не відновлює (`restoreDeadline` у request-repo); публічна сторінка дає 404.

import { and, count, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { managedPerformers, requests, responses, users } from "@/db/schema";
import { encodeAdminRequestsCursor, type AdminRequestsTypes } from "@/lib/admin/requests";
import { getDb } from "./db";
import { organicUser } from "./admin-stats";

const PAGE_SIZE = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const STATS_DAYS = 30;

const stateExpr = sql<AdminRequestsTypes.State>`case when ${requests.hiddenAt} is not null then 'hidden' when ${requests.status} = 'open' then 'open' when ${requests.closeReason} = 'expired' then 'expired' else 'closed' end`;

const stateWhere = (filter: AdminRequestsTypes.Filter) => {
  if (filter === "hidden") return isNotNull(requests.hiddenAt);
  if (filter === "open") return and(isNull(requests.hiddenAt), eq(requests.status, "open"));
  if (filter === "expired") return and(isNull(requests.hiddenAt), eq(requests.status, "closed"), eq(requests.closeReason, "expired"));
  if (filter === "closed") return and(isNull(requests.hiddenAt), eq(requests.status, "closed"), sql`${requests.closeReason} is not 'expired'`);
  return undefined;
};

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

export const listAdminRequests = async (input: { before: AdminRequestsTypes.Cursor | null; filter: AdminRequestsTypes.Filter; q: string }): Promise<AdminRequestsTypes.Page> => {
  const term = input.q.trim().slice(0, 80);
  const pattern = `%${escapeLike(term)}%`;
  const search = term
    ? or(sql`${requests.text} like ${pattern} escape '\\'`, sql`${users.displayName} like ${pattern} escape '\\'`, sql`${users.email} like ${pattern} escape '\\'`)
    : undefined;
  const rows = await getDb()
    .select({
      id: requests.id, text: sql<string>`substr(${requests.text}, 1, 240)`, authorId: users.id, authorName: users.displayName,
      state: stateExpr, createdAt: requests.createdAt, hiddenReason: requests.hiddenReason,
      responses: sql<number>`(select count(*) from ${responses} where ${responses.requestId} = ${requests.id})`,
    })
    .from(requests)
    .innerJoin(users, eq(users.id, requests.userId))
    .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
    .where(and(organicUser, stateWhere(input.filter), search, input.before ? sql`(${requests.createdAt}, ${requests.id}) < (${input.before.at}, ${input.before.id})` : undefined))
    .orderBy(desc(requests.createdAt), desc(requests.id))
    .limit(PAGE_SIZE + 1);
  const items = rows.slice(0, PAGE_SIZE);
  return { items, next: rows.length > PAGE_SIZE ? encodeAdminRequestsCursor(items[items.length - 1]) : null };
};

export const getAdminRequestStats = async (now = Date.now()): Promise<AdminRequestsTypes.Stats> => {
  const db = getDb();
  const since = now - (STATS_DAYS - 1) * DAY_MS;
  const base = db.select({ state: stateExpr, total: count() }).from(requests)
    .innerJoin(users, eq(users.id, requests.userId))
    .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
    .where(organicUser).groupBy(stateExpr);
  const [byState, recent, replies, daily] = await db.batch([
    base,
    db.select({
      last7: sql<number>`count(*) filter (where ${requests.createdAt} >= ${now - 7 * DAY_MS})`,
      last30: sql<number>`count(*) filter (where ${requests.createdAt} >= ${now - 30 * DAY_MS})`,
    }).from(requests).innerJoin(users, eq(users.id, requests.userId)).leftJoin(managedPerformers, eq(managedPerformers.userId, users.id)).where(organicUser),
    db.select({ total: count() }).from(responses).innerJoin(requests, eq(requests.id, responses.requestId)).innerJoin(users, eq(users.id, requests.userId))
      .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id)).where(organicUser),
    db.select({ day: sql<string>`date(${requests.createdAt} / 1000, 'unixepoch')`, total: count() }).from(requests)
      .innerJoin(users, eq(users.id, requests.userId)).leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
      .where(and(organicUser, sql`${requests.createdAt} >= ${since}`)).groupBy(sql`date(${requests.createdAt} / 1000, 'unixepoch')`),
  ]);
  const counts: Record<AdminRequestsTypes.State, number> = { open: 0, closed: 0, expired: 0, hidden: 0 };
  for (const row of byState) counts[row.state] = row.total;
  const perDay = new Map(daily.map((row) => [row.day, row.total]));
  const series = Array.from({ length: STATS_DAYS }, (_, index) => {
    const day = new Date(now - (STATS_DAYS - 1 - index) * DAY_MS).toISOString().slice(0, 10);
    return { day, total: perDay.get(day) ?? 0 };
  });
  return {
    total: counts.open + counts.closed + counts.expired + counts.hidden,
    byState: counts, last7: recent[0].last7, last30: recent[0].last30, responses: replies[0].total, daily: series,
  };
};

/** Ховає запит: закриває його, пам'ятає попередній стан, хто й чому. Повтор нічого не міняє. */
export const hideRequest = async ({ id, adminEmail, reason }: { id: string; adminEmail: string; reason: string }, now = Date.now()): Promise<"ok" | "not_found" | "already"> => {
  const db = getDb();
  const [row] = await db.select({ status: requests.status, hiddenAt: requests.hiddenAt }).from(requests).where(eq(requests.id, id)).limit(1);
  if (!row) return "not_found";
  if (row.hiddenAt !== null) return "already";
  const result = await db.update(requests)
    .set({ status: "closed", closedAt: now, hiddenAt: now, hiddenByEmail: adminEmail, hiddenReason: reason, hiddenFrom: row.status })
    .where(and(eq(requests.id, id), isNull(requests.hiddenAt))).returning({ id: requests.id });
  return result.length ? "ok" : "already";
};

/** Повертає запит у стан до приховування; відкритий починає строк життя заново. */
export const unhideRequest = async (id: string, now = Date.now()): Promise<"ok" | "not_found" | "not_hidden"> => {
  const db = getDb();
  const [row] = await db.select({ hiddenAt: requests.hiddenAt, hiddenFrom: requests.hiddenFrom }).from(requests).where(eq(requests.id, id)).limit(1);
  if (!row) return "not_found";
  if (row.hiddenAt === null) return "not_hidden";
  const reopen = row.hiddenFrom === "open";
  const result = await db.update(requests)
    .set({
      hiddenAt: null, hiddenByEmail: null, hiddenReason: null, hiddenFrom: null,
      ...(reopen ? { status: "open" as const, closedAt: null, closeReason: null, renewedAt: now, renewalAskedAt: null } : {}),
    })
    .where(and(eq(requests.id, id), isNotNull(requests.hiddenAt))).returning({ id: requests.id });
  return result.length ? "ok" : "not_hidden";
};
