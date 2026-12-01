// lib/server/fee-heir.ts
//
// Борг комісії видаленого акаунта. Пошту «могили» не зберігаємо: при видаленні з боргом лишається HMAC пошти із
// ключем AUTH_SECRET (заміна ключа рве цей зв'язок для вже видалених акаунтів), а хеш телефону лежить, як і раніше.
// Новий акаунт з тією самою поштою (будь-який вхід) чи тим самим підтвердженим телефоном забирає журнал, рахунки й
// спори з їхніми датами, один раз: «могила» дістає `fee_heir_user_id`, і все, що запишеться за її угодами пізніше,
// одразу йде спадкоємцю (`feePayerSql`). Цей файл не імпортує інші репозиторії комісії: вони імпортують його.

import { and, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { feeDisputes, feeEntries, feeInvoices, users } from "@/db/schema";
import { logServer } from "@/lib/telemetry/log";
import { getDb } from "./db";
import { readVar } from "./env";
import { sessionSecret } from "./session-secret";

export namespace FeeHeirTypes {
  /** За яким ключем знайшли «могилу». */
  export type Key = "email" | "phone";
  export type Move = { from: string; to: string; key: Key; now: number };
}

const MOVE_NOTE: Record<FeeHeirTypes.Key, string> = {
  email: "Перенесено борг комісії з видаленого акаунта з тією самою поштою",
  phone: "Перенесено борг комісії з видаленого акаунта з тим самим телефоном",
};

/** HMAC пошти для «могили» боржника; null без ключа (тоді зв'язку за поштою не буде, це видно в журналі). */
export const feeEmailHash = async (email: string): Promise<string | null> => {
  const secret = sessionSecret({ AUTH_SECRET: readVar("AUTH_SECRET"), DEPLOY_ENV: readVar("DEPLOY_ENV") });
  if (!secret) {
    logServer({ level: "error", event: "fee_email_hash_key_missing", message: "AUTH_SECRET не задано: борг не прив'язується до пошти" });
    return null;
  }
  const key = await crypto.subtle.importKey("raw", new Uint8Array(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  // Префікс відділяє цей хеш від інших підписів тим самим ключем.
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`fee-email:${email.trim().toLowerCase()}`));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
};

/** Хто платить за угоди цього власника: він сам або спадкоємець його боргу. Для вставки в журнал і спори. */
export const feePayerSql = (ownerUserId: string) => sql<string>`coalesce((select u.fee_heir_user_id from users u where u.id = ${ownerUserId}), ${ownerUserId})`;

/** Те саме у запиті з таблиці `deals`: платник за рядком угоди. */
export const feePayerOfDealSql = () => sql<string>`coalesce((select u.fee_heir_user_id from users u where u.id = deals.owner_user_id), deals.owner_user_id)`;

/** Ті з акаунтів, чий баланс комісії більший за нуль. */
export const owingAmong = async (userIds: string[]): Promise<string[]> => {
  if (userIds.length === 0) return [];
  const rows = await getDb()
    .select({ userId: feeEntries.userId })
    .from(feeEntries)
    .where(inArray(feeEntries.userId, userIds))
    .groupBy(feeEntries.userId)
    .having(sql`sum(${feeEntries.amount}) > 0`);
  return rows.map((row) => row.userId);
};

/**
 * Запити перенесення для одного `batch` (транзакція D1). Усі діють, лише поки «могила» ще без спадкоємця, а останній
 * його ставить: повтор і паралельний виклик нічого не переносять і другої примітки не пишуть.
 */
export const feeMoveStatements = ({ from, to, key, now }: FeeHeirTypes.Move) => {
  const db = getDb();
  const grave = and(eq(users.id, from), isNotNull(users.deletedAt), isNull(users.feeHeirUserId));
  const open = sql`exists (select 1 from users g where g.id = ${from} and g.deleted_at is not null and g.fee_heir_user_id is null)`;
  const note = db
    .insert(feeEntries)
    .select(
      db
        .select({
          id: sql<string>`${`fee_move_${from}`}`.as("id"),
          userId: sql<string>`${to}`.as("user_id"),
          kind: sql<string>`${"adjustment"}`.as("kind"),
          amount: sql<number>`0`.as("amount"),
          dealId: sql<null>`NULL`.as("deal_id"),
          stageId: sql<null>`NULL`.as("stage_id"),
          round: sql<number>`0`.as("round"),
          rateBp: sql<null>`NULL`.as("rate_bp"),
          baseAmount: sql<null>`NULL`.as("base_amount"),
          invoiceId: sql<null>`NULL`.as("invoice_id"),
          note: sql<string>`${MOVE_NOTE[key]}`.as("note"),
          createdBy: sql<string>`${"system"}`.as("created_by"),
          createdAt: sql<number>`${now}`.as("created_at"),
        })
        .from(users)
        .where(grave),
    )
    .onConflictDoNothing();
  return [
    note,
    db.update(feeEntries).set({ userId: to }).where(and(eq(feeEntries.userId, from), open)),
    db.update(feeInvoices).set({ userId: to }).where(and(eq(feeInvoices.userId, from), open)),
    db.update(feeDisputes).set({ customerUserId: to }).where(and(eq(feeDisputes.customerUserId, from), open)),
    // Раніші «могили», чиїм спадкоємцем був `from`, тепер ведуть одразу до нового акаунта.
    db.update(users).set({ feeHeirUserId: to }).where(and(eq(users.feeHeirUserId, from), open)),
    db.update(users).set({ feeHeirUserId: to, feeEmailHash: null }).where(grave),
  ] as const;
};

/**
 * Після успішного входу: забирає борг видалених акаунтів із тією самою поштою. Збій входу не ламає (лише в журнал):
 * наступний вхід спробує знову.
 */
export const claimFeeDebtByEmail = async (user: { id: string; email: string }, now = Date.now()): Promise<void> => {
  try {
    const hash = await feeEmailHash(user.email);
    if (!hash) return;
    const db = getDb();
    const graves = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.feeEmailHash, hash), isNotNull(users.deletedAt), isNull(users.feeHeirUserId), ne(users.id, user.id)));
    for (const from of await owingAmong(graves.map((row) => row.id))) await db.batch([...feeMoveStatements({ from, to: user.id, key: "email", now })]);
  } catch (error) {
    logServer({ level: "error", event: "fee_debt_claim_failed", message: error instanceof Error ? error.message : "unknown", detail: { userId: user.id } });
  }
};
