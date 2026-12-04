import { and, desc, eq, inArray, isNull, notLike, or, sql } from "drizzle-orm";
import { managedPerformers, mapRemovals, payments, placementGrants, placementInvoices, profiles, users } from "@/db/schema";
import { normalizeEmail } from "@/lib/auth/config";
import { CITIES } from "@/lib/map/cities";
import { missingForPublish } from "@/lib/profile/types";
import { getDb, inChunks } from "./db";
import { latestGrantId } from "./placement-grant-state";
import { placementCandidate } from "./placement-grant-repo";
import { tiersFor } from "./placement-repo";
import { getProfiles } from "./profile-repo";

const peopleFor = async (ids: string[]) => {
  const db = getDb();
  const matchInvoice = eq(payments.id, sql`'pay_mono_' || ${placementInvoices.invoiceId}`);
  const [accounts, cards, totals, tiers] = await Promise.all([
    inChunks(ids, (part) => db.select({
      id: users.id, email: users.email, displayName: users.displayName,
      grantId: placementGrants.id, grantTier: placementGrants.tier,
      removal: mapRemovals,
      eligible: sql<number>`case when ${placementCandidate} and ${managedPerformers.userId} is null and ${mapRemovals.id} is null then 1 else 0 end`,
    }).from(users)
      .leftJoin(placementGrants, eq(placementGrants.id, latestGrantId(users.id)))
      .leftJoin(mapRemovals, and(eq(mapRemovals.userId, users.id), isNull(mapRemovals.liftedAt)))
      .leftJoin(managedPerformers, eq(managedPerformers.userId, users.id))
      .where(and(inArray(users.id, part), isNull(users.deletedAt)))),
    getProfiles(ids),
    inChunks(ids, (part) => db.select({
      userId: payments.userId,
      total: sql<number>`sum(${payments.amount})`,
      bank: sql<number>`sum(case when ${placementInvoices.id} is not null and ${payments.amount} > 0 then ${payments.amount} else 0 end)`,
      adjustments: sql<number>`sum(case when substr(${payments.id}, 1, 7) = 'refund_' then ${payments.amount} else 0 end)`,
    }).from(payments)
      .leftJoin(placementInvoices, and(eq(placementInvoices.userId, payments.userId), matchInvoice))
      .where(inArray(payments.userId, part)).groupBy(payments.userId)),
    tiersFor(ids),
  ]);
  const money = new Map(totals.map((entry) => [entry.userId, entry]));
  return accounts.map((account) => {
    const profile = cards.get(account.id);
    const missing = profile ? missingForPublish(profile) : ["профіль"];
    if (profile?.cityId && !CITIES.some((city) => city.id === profile.cityId)) missing.push("місто зі списку");
    const balance = money.get(account.id);
    const { id, email, grantId, grantTier, removal, eligible } = account;
    return {
      id, email, grantId, grantTier, eligible: Boolean(eligible), missing,
      name: profile?.name || account.displayName || email.split("@")[0],
      published: profile?.published ?? false,
      tier: tiers.get(id) ?? 1,
      bank: balance?.bank ?? 0,
      total: balance?.total ?? 0,
      adjustments: balance?.adjustments ?? 0,
      otherCredits: balance ? balance.total - balance.bank - balance.adjustments : 0,
      removal: removal && { at: removal.createdAt, reason: removal.reason, refunded: removal.refunded, adminEmail: removal.adminEmail },
    };
  });
};

export type AdminPlacementPerson = Awaited<ReturnType<typeof peopleFor>>[number];

export const listPlacementPeople = async () => {
  const db = getDb();
  const [paid, blocked, granted, invoiced] = await Promise.all([
    db.selectDistinct({ id: payments.userId }).from(payments),
    db.selectDistinct({ id: mapRemovals.userId }).from(mapRemovals).where(isNull(mapRemovals.liftedAt)),
    db.selectDistinct({ id: placementGrants.userId }).from(placementGrants),
    db.selectDistinct({ id: placementInvoices.userId }).from(placementInvoices)
      .where(or(eq(placementInvoices.status, "reversed"), eq(placementInvoices.status, "success"))),
  ]);
  const people = await peopleFor([...new Set([...paid, ...blocked, ...granted, ...invoiced].map(({ id }) => id))]);
  return people.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "uk"));
};

const nameMatch = (column: typeof users.displayName | typeof profiles.name, value: string) => {
  const lower = value.toLocaleLowerCase("uk");
  // SQLite lower() on D1 only folds ASCII. Normalize the non-ASCII letters used by this query.
  const letters = [...new Set(lower)].filter((letter) =>
    letter.codePointAt(0)! > 127 && letter !== letter.toUpperCase() && [...letter.toUpperCase()].length === 1,
  );
  if (letters.length === 0) return sql`instr(lower(${column}), ${lower}) > 0`;
  const target = letters.join("");
  const source = target.toUpperCase();
  return sql`(
    with recursive folded(name, pos) as (
      select lower(${column}), 1
      union all
      select replace(name, substr(${source}, pos, 1), substr(${target}, pos, 1)), pos + 1
      from folded where pos <= ${letters.length}
    )
    select instr(name, ${lower}) > 0 from folded where pos = ${letters.length + 1}
  )`;
};

export const searchPlacementPeople = async (query: string) => {
  const db = getDb();
  const id = query.startsWith("me-") ? query.slice(3) : query;
  const rows = await db.select({ id: users.id }).from(users)
    .leftJoin(profiles, eq(profiles.userId, users.id))
    .where(and(isNull(users.deletedAt), notLike(users.id, "demo-%"), or(
      eq(users.id, id),
      eq(users.email, normalizeEmail(query)),
      query.includes("@") ? undefined : nameMatch(users.displayName, query),
      query.includes("@") ? undefined : nameMatch(profiles.name, query),
    )))
    .orderBy(desc(users.createdAt), users.id)
    .limit(26);
  return { people: await peopleFor(rows.slice(0, 25).map((row) => row.id)), truncated: rows.length > 25 };
};

export const listPlacementGrantHistory = async (userId: string, before: number | null) => {
  const db = getDb();
  const rows = await db.select({
    id: placementGrants.id, tier: placementGrants.tier, reason: placementGrants.reason,
    actorUserId: placementGrants.actorUserId, createdAt: placementGrants.createdAt,
  }).from(placementGrants).where(and(eq(placementGrants.userId, userId), before === null ? undefined : sql`${placementGrants.id} < ${before}`))
    .orderBy(desc(placementGrants.id)).limit(21);
  return { rows: rows.slice(0, 20), next: rows.length > 20 ? rows[19]?.id ?? null : null };
};
