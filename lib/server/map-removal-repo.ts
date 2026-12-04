// lib/server/map-removal-repo.ts
//
// Зняття з карти за рішенням модератора, коли підтримка вирішила повернути гроші за розміщення. Дія: профіль неопублікований,
// оплачений рівень обнулено компенсаційним записом у payments (мінус уся сума, id `refund_…`), публікація заборонена, поки
// модератор не зніме блок. Саме повернення грошей у банку власник робить вручну, тут лише запис. Журнал: таблиця map_removals.

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { mapRemovals, payments, profiles, users } from "@/db/schema";
import { getDb } from "./db";
import { revokePlacementFor } from "./placement-grant-state";
import { nextPlacementLedgerTime } from "./placement-ledger";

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
  const now = Date.now();
  const id = `mrm_${crypto.randomUUID().slice(0, 8)}`;
  // Суму читаємо всередині batch, щоб банківське повернення, яке вже записалося, не віднялося вдруге.
  const balance = sql<number>`(
    select max(coalesce(sum(${payments.amount}), 0), 0) from ${payments} where ${payments.userId} = ${userId}
  )`;
  const removal = db.insert(mapRemovals).values({ id, userId, reason, refunded: balance, adminUserId, adminEmail, createdAt: now })
    .returning({ refunded: mapRemovals.refunded });
  const unpublish = db.update(profiles).set({ published: false, updatedAt: now }).where(eq(profiles.userId, userId));
  const refundId = `refund_${crypto.randomUUID().slice(0, 8)}`;
  const compensation = db.insert(payments).select(db.select({
    id: sql<string>`${refundId}`.as("id"),
    userId: mapRemovals.userId,
    amount: sql<number>`-${mapRemovals.refunded}`.as("amount"),
    tierAfter: sql<number>`1`.as("tier_after"),
    createdAt: nextPlacementLedgerTime(userId, now).as("created_at"),
  }).from(mapRemovals).where(and(eq(mapRemovals.id, id), gt(mapRemovals.refunded, 0))));
  const revoke = revokePlacementFor(db, { userId, actorUserId: adminUserId, reason, now });
  try {
    const [[saved]] = await db.batch([removal, unpublish, revoke, compensation]);
    return { kind: "removed", refunded: saved.refunded };
  } catch (error) {
    if (await isMapBlocked(userId)) return { kind: "already" };
    throw error;
  }
};

/**
 * Ховає профіль без грошових наслідків (тестовий, спірний): запис журналу з `refunded = 0` і `published = false` одним
 * пакетом. Платежі й рівень не чіпаємо. Якщо профіль був опублікований, зняття блоку публікує його знову.
 */
export const hideProfile = async (input: { userId: string; reason: string; adminUserId: string; adminEmail: string }): Promise<"ok" | "missing" | "already"> => {
  const { userId, reason, adminUserId, adminEmail } = input;
  const db = getDb();
  const [row] = await db.select({ published: profiles.published }).from(users).leftJoin(profiles, eq(profiles.userId, users.id)).where(eq(users.id, userId)).limit(1);
  if (!row) return "missing";
  if (await isMapBlocked(userId)) return "already";
  const now = Date.now();
  try {
    await db.batch([
      db.insert(mapRemovals).values({ id: `mrm_${crypto.randomUUID().slice(0, 8)}`, userId, reason, refunded: 0, adminUserId, adminEmail, createdAt: now, restorePublished: row.published === true }),
      db.update(profiles).set({ published: false, updatedAt: now }).where(eq(profiles.userId, userId)),
    ]);
    return "ok";
  } catch (error) {
    if (await isMapBlocked(userId)) return "already";
    throw error;
  }
};

/** Знімає блок. Профіль після грошового зняття не публікує й рівень не повертає; після простого приховання публікує знову. */
export const liftMapBlock = async (userId: string, adminEmail: string): Promise<boolean> => {
  const db = getDb();
  const [lifted] = await db.update(mapRemovals).set({ liftedAt: Date.now(), liftedByEmail: adminEmail })
    .where(and(eq(mapRemovals.userId, userId), isNull(mapRemovals.liftedAt))).returning({ restore: mapRemovals.restorePublished });
  if (!lifted) return false;
  if (lifted.restore) await db.update(profiles).set({ published: true, updatedAt: Date.now() }).where(eq(profiles.userId, userId));
  return true;
};
