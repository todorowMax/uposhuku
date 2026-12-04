// lib/server/fee-booking.ts
//
// Запис комісії за фактом у журнал (D1). Коли пора, вирішує dueAccruals (lib/fees/marks.ts). Викликають це кожен успішний
// запис угоди (deal-repo: writeGuarded), рішення модератора й крок `book_fees` у /api/internal/tick, тож пропущений запис
// наздоганяється. Нарахування й мітка `feeBookedAt` в етапі йдуть одним batch лише для прочитаної ревізії угоди: якщо її
// встигли змінити (скасували позначку, відкрили спір), не пишеться нічого. Повтор спиняє унікальний індекс за угодою,
// етапом і номером нарахування. Цей файл не імпортує deal-repo: той імпортує його.

import { and, eq, sql } from "drizzle-orm";
import { deals, feeEntries } from "@/db/schema";
import { dueAccruals, FEE_UNDO_MS } from "@/lib/fees/marks";
import type { Deal } from "@/lib/deals/types";
import { logPaymentFailure } from "./payment-failure-log";
import { getDb } from "./db";
import { stampAfter } from "./deal-revision";
import { feePayerOfDealSql, feePayerSql } from "./fee-heir";

/** Скільки угод із незаписаною комісією бере один прохід tick. */
export const FEE_BOOK_LIMIT = 50;

export namespace FeeBookingTypes {
  export type Report = { checked: number; booked: number };
}

const write = async (dealId: string, now: number): Promise<Deal | null> => {
  const db = getDb();
  const [row] = await db.select().from(deals).where(eq(deals.id, dealId)).limit(1);
  if (!row) return null;
  const deal = JSON.parse(row.data) as Deal;
  const accruals = dueAccruals(deal, now);
  if (accruals.length === 0) return null;
  const unchanged = and(eq(deals.id, row.id), eq(deals.updatedAt, row.updatedAt));
  // Запис міг уже бути (позначка, старіша за feeBookedAt): тоді в етап іде час того запису, а другого не буде.
  const known = await db
    .select({ stageId: feeEntries.stageId, round: feeEntries.round, createdAt: feeEntries.createdAt })
    .from(feeEntries)
    .where(and(eq(feeEntries.dealId, row.id), eq(feeEntries.kind, "accrual")));
  const bookedAt = new Map(
    accruals.map((item) => [item.stageId, new Date(known.find((entry) => entry.stageId === item.stageId && entry.round === item.round)?.createdAt ?? now).toISOString()]),
  );
  const next: Deal = { ...deal, stages: deal.stages.map((stage) => (bookedAt.has(stage.id) ? { ...stage, feeBookedAt: bookedAt.get(stage.id) } : stage)) };
  const inserts = accruals.map((item) =>
    db
      .insert(feeEntries)
      .select(
        db
          .select({
            id: sql<string>`${`fee_${crypto.randomUUID().slice(0, 12)}`}`.as("id"),
            userId: feePayerSql(row.ownerUserId).as("user_id"),
            kind: sql<string>`${"accrual"}`.as("kind"),
            amount: sql<number>`${item.amountKop}`.as("amount"),
            dealId: sql<string>`${item.dealId}`.as("deal_id"),
            stageId: sql<string>`${item.stageId}`.as("stage_id"),
            round: sql<number>`${item.round}`.as("round"),
            rateBp: sql<number>`${item.rateBp}`.as("rate_bp"),
            baseAmount: sql<number>`${item.baseKop}`.as("base_amount"),
            invoiceId: sql<null>`NULL`.as("invoice_id"),
            note: sql<null>`NULL`.as("note"),
            createdBy: sql<string>`${"system"}`.as("created_by"),
            createdAt: sql<number>`${now}`.as("created_at"),
          })
          .from(deals)
          .where(unchanged),
      )
      .onConflictDoNothing(),
  );
  const update = db
    .update(deals)
    .set({ data: JSON.stringify(next), updatedAt: stampAfter(row, now) })
    .where(unchanged)
    .returning({ id: deals.id });
  const [first, ...rest] = inserts;
  const results = await db.batch([first, ...rest, update]);
  const written = results[results.length - 1] as { id: string }[];
  return written.length > 0 ? next : null;
};

/**
 * Записує належну комісію однієї угоди. Повертає угоду з мітками `feeBookedAt` або null, коли писати нема чого, угоду
 * щойно змінили чи запис упав. Збій лише в журнал: дія з угодою вже збережена, а запис повторить tick. У журнал
 * не йдуть ні пошта, ні суми, лише id.
 */
export const bookDueFees = async (dealId: string, now = Date.now()): Promise<Deal | null> => {
  try {
    return await write(dealId, now);
  } catch (error) {
    const userId = await Promise.resolve().then(async () => {
      const [row] = await getDb().select({ userId: feePayerOfDealSql() }).from(deals).where(eq(deals.id, dealId)).limit(1);
      return row?.userId ?? null;
    }).catch(() => null);
    logPaymentFailure("fee_accrual_failed", { id: dealId, userId }, error);
    return null;
  }
};

/** Прохід tick: угоди з етапами, за які комісію вже пора записати, а мітки `feeBookedAt` ще немає. */
export const bookPendingFees = async (now = Date.now()): Promise<FeeBookingTypes.Report> => {
  const cutoff = new Date(now - FEE_UNDO_MS).toISOString();
  // Той самий відбір, що в dueAccruals, щоб угоди, яким ще рано, не займали місця в пакеті.
  const pending = sql`exists (select 1 from json_each(${deals.data}, '$.stages') as s where
    json_extract(s.value, '$.status') in ('claimed', 'funded', 'delivered', 'released')
    and json_extract(s.value, '$.feeBookedAt') is null
    and coalesce(json_extract(s.value, '$.feeDispute.status'), '') <> 'open'
    and (json_extract(s.value, '$.paidMark.at') is null
      or json_extract(s.value, '$.paidMark.at') <= ${cutoff}
      or json_extract(s.value, '$.feeDispute.status') = 'paid'
      or (json_extract(s.value, '$.paidMark.by') = 'customer' and json_extract(s.value, '$.status') <> 'claimed')
      or (json_extract(s.value, '$.paidMark.by') = 'performer' and json_extract(s.value, '$.status') = 'released')))`;
  const rows = await getDb()
    .select({ id: deals.id })
    .from(deals)
    .where(and(sql`json_extract(${deals.data}, '$.method') = 'direct'`, sql`json_extract(${deals.data}, '$.fee.rateBp') is not null`, pending))
    // У випадковому порядку: угода, запис якої щоразу падає, не тримає за межею пакета решту.
    .orderBy(sql`random()`)
    .limit(FEE_BOOK_LIMIT);
  const report: FeeBookingTypes.Report = { checked: rows.length, booked: 0 };
  // Збій чи конфлікт однієї угоди вже в журналі bookDueFees і решту не зупиняє: її візьме наступний прохід.
  for (const row of rows) if (await bookDueFees(row.id, now)) report.booked += 1;
  return report;
};
