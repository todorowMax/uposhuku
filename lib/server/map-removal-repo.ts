// lib/server/map-removal-repo.ts
//
// Зняття з карти за рішенням модератора, коли підтримка вирішила повернути гроші за розміщення. Дія: профіль неопублікований,
// оплачений рівень обнулено компенсаційним записом у payments (мінус уся сума, id `refund_…`), публікація заборонена, поки
// модератор не зніме блок. Саме повернення грошей у банку власник робить вручну, тут лише запис. Журнал: таблиця map_removals.

import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { mapRemovals, payments, profiles, users } from "@/db/schema";
import type { PlacementTier } from "@/lib/map/types";
import { getDb, inChunks } from "./db";
import { tiersFor, totalsByUser } from "./placement-repo";

export type RemovalOutcome = { kind: "removed"; refunded: number } | { kind: "already" } | { kind: "missing" };

/** Чи людині зараз заборонено публікувати профіль (є зняття без `lifted_at`). */
export const isMapBlocked = async (userId: string): Promise<boolean> =>
  (await getDb().select({ id: mapRemovals.id }).from(mapRemovals).where(and(eq(mapRemovals.userId, userId), isNull(mapRemovals.liftedAt))).limit(1)).length > 0;

/**
 * Знімає людину з карти. Одним пакетом: запис журналу, компенсація в payments і `published = false`. Повторне зняття
 * нічого не додає: блок уже є (і унікальний індекс не дасть другого рядка навіть за гонки).
 */
export const removeFromMap = async (input: { userId: string; reason: string; adminUserId: string; adminEmail: string }): Promise<RemovalOutcome> => {
  const { userId, reason, adminUserId, adminEmail } = input;
  const db = getDb();
  if ((await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1)).length === 0) return { kind: "missing" };
  if (await isMapBlocked(userId)) return { kind: "already" };
  const refunded = (await totalsByUser()).get(userId) ?? 0;
  const now = Date.now();
  const removal = db.insert(mapRemovals).values({ id: `mrm_${crypto.randomUUID().slice(0, 8)}`, userId, reason, refunded, adminUserId, adminEmail, createdAt: now });
  const unpublish = db.update(profiles).set({ published: false, updatedAt: now }).where(eq(profiles.userId, userId));
  const compensation = db.insert(payments).values({ id: `refund_${crypto.randomUUID().slice(0, 8)}`, userId, amount: -refunded, tierAfter: 1, createdAt: now });
  try {
    await db.batch(refunded > 0 ? [removal, unpublish, compensation] : [removal, unpublish]);
  } catch (error) {
    if (await isMapBlocked(userId)) return { kind: "already" };
    throw error;
  }
  return { kind: "removed", refunded };
};

/** Знімає блок. Профіль не публікує й рівень не повертає: людина публікується сама й платить заново. */
export const liftMapBlock = async (userId: string, adminEmail: string): Promise<boolean> =>
  (await getDb().update(mapRemovals).set({ liftedAt: Date.now(), liftedByEmail: adminEmail }).where(and(eq(mapRemovals.userId, userId), isNull(mapRemovals.liftedAt))).returning({ id: mapRemovals.id })).length > 0;

export type PlacementPerson = {
  userId: string;
  name: string;
  email: string;
  published: boolean;
  /** Чиста сума оплат у гривнях (після повернень). */
  total: number;
  level: PlacementTier;
  removal: { at: number; reason: string; refunded: number; adminEmail: string } | null;
};

/** Хто платив за розміщення або зараз під блоком: найбільші суми першими, потім за часом. */
export const listPlacementPeople = async (): Promise<PlacementPerson[]> => {
  const db = getDb();
  const payers = await db.select({ userId: payments.userId }).from(payments).groupBy(payments.userId);
  const blocked = await db.select().from(mapRemovals).where(isNull(mapRemovals.liftedAt)).orderBy(desc(mapRemovals.createdAt));
  const ids = [...new Set([...payers.map((row) => row.userId), ...blocked.map((row) => row.userId)])];
  if (ids.length === 0) return [];
  const [people, cards, totals, levels] = await Promise.all([
    inChunks(ids, (chunk) => db.select({ id: users.id, email: users.email, displayName: users.displayName }).from(users).where(inArray(users.id, chunk))),
    inChunks(ids, (chunk) => db.select({ userId: profiles.userId, name: profiles.name, published: profiles.published }).from(profiles).where(inArray(profiles.userId, chunk))),
    totalsByUser(),
    tiersFor(ids),
  ]);
  const card = new Map(cards.map((row) => [row.userId, row]));
  const block = new Map(blocked.map((row) => [row.userId, row]));
  return people
    .map((person): PlacementPerson => {
      const removal = block.get(person.id);
      return {
        userId: person.id,
        name: card.get(person.id)?.name || person.displayName || person.email.split("@")[0],
        email: person.email,
        published: card.get(person.id)?.published ?? false,
        total: totals.get(person.id) ?? 0,
        level: levels.get(person.id) ?? 1,
        removal: removal ? { at: removal.createdAt, reason: removal.reason, refunded: removal.refunded, adminEmail: removal.adminEmail } : null,
      };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "uk"));
};
