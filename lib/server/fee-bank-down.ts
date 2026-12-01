// lib/server/fee-bank-down.ts
//
// Позначка «банк щойно не дав заплатити»: поки вона свіжа, боржника не обмежуємо (вимога аудиту: помилка банку не
// блокує). Лежить у спільному обліку спроб (`auth_attempts`), який tick чистить сам. Ставить і знімає її лише
// POST /api/fees/invoice.

import { and, eq, gt } from "drizzle-orm";
import { authAttempts } from "@/db/schema";
import { takeAttempt } from "./attempts";
import { getDb } from "./db";

/** Скільки після збою банку не обмежуємо. */
export const FEE_BANK_DOWN_MS = 60 * 60_000;

const keyOf = (userId: string) => `feeBankDown:${userId}`;

export const noteFeeBankFailure = async (userId: string, now = Date.now()): Promise<void> => {
  await takeAttempt(getDb(), { key: keyOf(userId), kind: "rate", max: 1, windowMs: FEE_BANK_DOWN_MS, at: now });
};

/** Банк знову створив рахунок: обмеження діють, як і раніше. */
export const clearFeeBankFailure = async (userId: string): Promise<void> => {
  await getDb().delete(authAttempts).where(eq(authAttempts.key, keyOf(userId)));
};

export const feeBankFailedRecently = async (userId: string, now = Date.now()): Promise<boolean> => {
  const rows = await getDb()
    .select({ id: authAttempts.id })
    .from(authAttempts)
    .where(and(eq(authAttempts.key, keyOf(userId)), eq(authAttempts.kind, "rate"), gt(authAttempts.createdAt, now - FEE_BANK_DOWN_MS)))
    .limit(1);
  return rows.length > 0;
};
