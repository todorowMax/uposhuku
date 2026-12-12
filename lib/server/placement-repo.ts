// lib/server/placement-repo.ts
//
// Грошовий рівень залежить від оплат інших виконавців. Ручна видача задає
// мінімум і не змінює сум у payments. Справжні оплати зараховує Monobank;
// addPayment лишився для тестів.

import { eq, sql } from "drizzle-orm";
import { payments } from "@/db/schema";
import type { PlacementTier } from "@/lib/map/types";
import { effectivePlacementTier, quote, tierFor, type PaidTier } from "@/lib/placement/pricing";
import type { Payment, Placement } from "@/lib/placement/types";
import { getDb } from "./db";
import { activePlacementGrants, getLatestGrant } from "./placement-grant-state";

/**
 * Додатні залишки кожного платника: userId → сума. Нульовий або від’ємний залишок не впливає на ціни інших.
 */
export const totalsByUser = async (): Promise<Map<string, number>> => {
  const rows = await getDb().select({ userId: payments.userId, total: sql<number>`sum(${payments.amount})` }).from(payments).groupBy(payments.userId).having(sql`sum(${payments.amount}) > 0`);
  return new Map(rows.map((row) => [row.userId, Number(row.total)]));
};

const othersOf = (all: Map<string, number>, userId: string) => [...all].filter(([id]) => id !== userId).map(([, total]) => total);

export const getPlacement = async (userId: string): Promise<Placement> => {
  const [all, rows, grant] = await Promise.all([totalsByUser(), getDb().select().from(payments).where(eq(payments.userId, userId)), getLatestGrant(userId)]);
  const total = all.get(userId) ?? 0;
  const prices = quote(othersOf(all, userId));
  const list: Payment[] = rows
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((row) => ({ id: row.id, amount: row.amount, createdAt: new Date(row.createdAt).toISOString(), tierAfter: row.tierAfter as Payment["tierAfter"] }));
  const paidTier = tierFor(total, prices);
  const grantedTier = (grant?.tier ?? null) as PaidTier | null;
  return { total, paidTier, grantedTier, tier: effectivePlacementTier(paidTier, grantedTier), prices, payments: list };
};

/** Рівень людини після того, як до її сум додадуть `amount`. */
export const tierAfterPayment = async (userId: string, amount: number): Promise<PlacementTier> => {
  const all = await totalsByUser();
  return tierFor((all.get(userId) ?? 0) + amount, quote(othersOf(all, userId)));
};

export const addPayment = async (userId: string, amount: number): Promise<Placement> => {
  const tierAfter = await tierAfterPayment(userId, amount);
  await getDb().insert(payments).values({ id: `pay_${crypto.randomUUID().slice(0, 8)}`, userId, amount, tierAfter, createdAt: Date.now() });
  return getPlacement(userId);
};

/** Рівні всіх платників та одержувачів ручного розміщення для карти. */
const effectiveTiers = (all: Map<string, number>, grants: Map<string, PaidTier>) => {
  const result = new Map<string, ReturnType<typeof tierFor>>();
  for (const userId of new Set([...all.keys(), ...grants.keys()])) {
    const paid = tierFor(all.get(userId) ?? 0, quote(othersOf(all, userId)));
    result.set(userId, effectivePlacementTier(paid, grants.get(userId) ?? null));
  }
  return result;
};

export const tiersByUser = async () => {
  const [all, grants] = await Promise.all([totalsByUser(), activePlacementGrants()]);
  return effectiveTiers(all, grants);
};

/** Після банківського сторно проводка зникає. Залишок і момент його першого досягнення рахуємо з тієї самої історії. */
const mapBalances = () => getDb().all<{ userId: string; total: number; reachedAt: number }>(sql`
  with history as (
    select user_id, created_at,
      sum(amount) over (partition by user_id) as total,
      sum(amount) over (partition by user_id order by created_at, id rows unbounded preceding) as balance
    from payments
  )
  select user_id as userId, total, min(created_at) as reachedAt
  from history where total > 0 and balance = total
  group by user_id, total
`);

export const mapPlacementSnapshot = async () => {
  const [balances, grants] = await Promise.all([mapBalances(), activePlacementGrants()]);
  const totals = new Map(balances.map(({ userId, total }) => [userId, total]));
  return {
    tiers: effectiveTiers(totals, grants),
    balances: new Map(balances.map((row) => [row.userId, row])),
  };
};

/** Видимі рівні вибраних людей. Збігаються з getPlacement(id).tier. */
export const tiersFor = async (userIds: string[]): Promise<Map<string, ReturnType<typeof tierFor>>> => {
  const [all, grants] = await Promise.all([totalsByUser(), activePlacementGrants()]);
  const unpaid = tierFor(0, quote([...all.values()]));
  return new Map([...new Set(userIds)].map((userId) => {
    const total = all.get(userId);
    const paid = total === undefined ? unpaid : tierFor(total, quote(othersOf(all, userId)));
    return [userId, effectivePlacementTier(paid, grants.get(userId) ?? null)];
  }));
};
