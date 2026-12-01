// lib/server/fee-debtors.ts
//
// Боржники комісії для модератора (/admin?tab=fees) і ручне коригування їхнього журналу. Виправлення журналу це лише
// новий запис `adjustment` з причиною, поштою модератора й часом; `invoice_id` він не має ніколи (інакше розрахунок
// строку прийняв би його за повернуту банком оплату).

import { asc, eq, sql } from "drizzle-orm";
import { feeEntries, users } from "@/db/schema";
import type { FeeDebtorRow } from "@/lib/admin/types";
import { balanceOf } from "@/lib/fees/fees";
import { dueDateOf, overdueKop } from "@/lib/fees/due";
import { getDb } from "./db";
import { feeDueEntries } from "./fee-repo";

/** Скільки боржників показуємо: прострочені зверху. */
export const FEE_DEBTORS_LIMIT = 200;

/** Борг, прострочена частина й строк однієї людини. */
export const feeDebtOf = async (userId: string, now = Date.now()) => {
  const entries = await feeDueEntries(userId);
  return { balanceKop: balanceOf(entries), overdueKop: overdueKop(entries, now), dueAt: dueDateOf(entries) };
};

export const listFeeDebtors = async (now = Date.now()): Promise<FeeDebtorRow[]> => {
  const rows = await getDb()
    .select({ userId: feeEntries.userId, email: users.email, name: users.displayName, deletedAt: users.deletedAt })
    .from(feeEntries)
    .innerJoin(users, eq(users.id, feeEntries.userId))
    .groupBy(feeEntries.userId)
    .having(sql`sum(${feeEntries.amount}) > 0`)
    .orderBy(asc(sql`min(${feeEntries.createdAt})`))
    .limit(FEE_DEBTORS_LIMIT);
  const debtors = await Promise.all(
    rows.map(async (row): Promise<FeeDebtorRow> => ({
      userId: row.userId,
      email: row.deletedAt === null ? row.email : null,
      name: row.name,
      deleted: row.deletedAt !== null,
      ...(await feeDebtOf(row.userId, now)),
    })),
  );
  return debtors.sort((a, b) => b.overdueKop - a.overdueKop || b.balanceKop - a.balanceKop);
};

/** Додає коригування. false, коли такої людини немає. */
export const addFeeAdjustment = async (input: { userId: string; amountKop: number; reason: string; adminEmail: string; now?: number }): Promise<boolean> => {
  const { userId, amountKop, reason, adminEmail, now = Date.now() } = input;
  const [user] = await getDb().select({ id: users.id }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return false;
  await getDb()
    .insert(feeEntries)
    .values({ id: `fee_adj_${crypto.randomUUID().slice(0, 12)}`, userId, kind: "adjustment", amount: amountKop, note: reason, createdBy: adminEmail, createdAt: now });
  return true;
};
