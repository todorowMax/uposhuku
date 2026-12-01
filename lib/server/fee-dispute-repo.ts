// lib/server/fee-dispute-repo.ts
//
// Спори щодо комісії за фактом (D1; правила в lib/fees/marks.ts). Стан спору живе в етапі угоди, а причина й рішення
// в таблиці fee_disputes. Обидва записи (а в рішенні «платежу не було» ще й коригування журналу) йдуть одним batch і лише
// для прочитаної ревізії угоди: гонку зі скасуванням позначки, дією другої сторони чи записом комісії виграє хтось один.

import { and, desc, eq, sql } from "drizzle-orm";
import { deals, feeDisputes, feeEntries } from "@/db/schema";
import { VOID_ENTRY_PREFIX } from "@/lib/fees/due";
import { checkDisputeReason, resolveDispute, withOpenDispute } from "@/lib/fees/marks";
import { performerIdOf } from "@/lib/deals/parties";
import type { Deal, DealStage, FeeDecision, FeeSide } from "@/lib/deals/types";
import { getDb } from "./db";
import { DEAL_CONFLICT } from "./deal-repo";
import { stampAfter } from "./deal-revision";
import { feePayerOfDealSql } from "./fee-heir";
import { bookDueFees } from "./fee-booking";

export type StoredFeeDispute = typeof feeDisputes.$inferSelect;

export namespace FeeDisputeTypes {
  export type Opened = { deal: Deal; stage: DealStage; ownerUserId: string; disputeId: string; side: FeeSide };
  export type Decided = { deal: Deal; stage: DealStage; ownerUserId: string };
  export type Decision = { id: string; decision: FeeDecision; adminEmail: string; comment: string; now?: number };
}

const sideOf = (row: typeof deals.$inferSelect, userId: string): FeeSide | null => {
  if (row.ownerUserId === userId) return "customer";
  return row.performerId === performerIdOf(userId) ? "performer" : null;
};

/** Відкрити спір. null: угоди немає або людина не її сторона (404). Рядок: відмова для людини. */
export const openFeeDispute = async (input: { userId: string; dealId: string; stageId?: string; reason: unknown; now?: number }): Promise<FeeDisputeTypes.Opened | string | null> => {
  const { userId, dealId, stageId, now = Date.now() } = input;
  const db = getDb();
  const [row] = await db.select().from(deals).where(eq(deals.id, dealId)).limit(1);
  if (!row) return null;
  const side = sideOf(row, userId);
  if (!side) return null;
  const checked = checkDisputeReason(input.reason);
  if ("error" in checked) return checked.error;
  const disputeId = `fdp_${crypto.randomUUID().slice(0, 10)}`;
  const next = withOpenDispute(JSON.parse(row.data) as Deal, stageId, { id: disputeId, side, now });
  if (typeof next === "string") return next;
  const stage = next.stages.find((item) => item.id === stageId);
  if (!stage) return "Етапу не знайдено.";
  const unchanged = and(eq(deals.id, row.id), eq(deals.updatedAt, row.updatedAt));
  const insert = db
    .insert(feeDisputes)
    .select(
      db
        .select({
          id: sql<string>`${disputeId}`.as("id"),
          dealId: deals.id,
          stageId: sql<string>`${stage.id}`.as("stage_id"),
          round: sql<number>`${stage.feeRound ?? 0}`.as("round"),
          customerUserId: feePayerOfDealSql().as("customer_user_id"),
          openedByUserId: sql<string>`${userId}`.as("opened_by_user_id"),
          side: sql<FeeSide>`${side}`.as("side"),
          reason: sql<string>`${checked.reason}`.as("reason"),
          status: sql<"open">`${"open"}`.as("status"),
          createdAt: sql<number>`${now}`.as("created_at"),
          decidedAt: sql<null>`NULL`.as("decided_at"),
          decidedByEmail: sql<null>`NULL`.as("decided_by_email"),
          decideComment: sql<null>`NULL`.as("decide_comment"),
        })
        .from(deals)
        .where(unchanged),
    )
    .onConflictDoNothing();
  // Угода змінюється лише разом із записом спору: інакше етап показував би спір, якого модератор не бачить.
  const inserted = sql`exists (select 1 from ${feeDisputes} where ${feeDisputes.id} = ${disputeId})`;
  const update = db
    .update(deals)
    .set({ data: JSON.stringify(next), updatedAt: stampAfter(row, now) })
    .where(and(unchanged, inserted))
    .returning({ id: deals.id });
  const [, written] = await db.batch([insert, update]);
  return written.length > 0 ? { deal: next, stage, ownerUserId: row.ownerUserId, disputeId, side } : DEAL_CONFLICT;
};

export const listOpenFeeDisputes = async (): Promise<StoredFeeDispute[]> => getDb().select().from(feeDisputes).where(eq(feeDisputes.status, "open")).orderBy(desc(feeDisputes.createdAt)).limit(200);

export const getFeeDispute = async (id: string): Promise<StoredFeeDispute | null> => (await getDb().select().from(feeDisputes).where(eq(feeDisputes.id, id)).limit(1))[0] ?? null;

export const feeDisputesOfDeal = async (dealId: string): Promise<StoredFeeDispute[]> => getDb().select().from(feeDisputes).where(eq(feeDisputes.dealId, dealId)).orderBy(feeDisputes.createdAt);

/**
 * Рішення модератора (другий фактор перевіряє маршрут). «Платіж був»: комісія лишається, а незаписану записуємо.
 * «Платежу не було»: записану знімає коригування без рахунку банку, етап повертається в pending. Хто, коли й чому
 * вирішив, лишається в записі спору. null: спору немає. Рядок: відмова для людини.
 */
export const decideFeeDispute = async (input: FeeDisputeTypes.Decision): Promise<FeeDisputeTypes.Decided | string | null> => {
  const { id, decision, adminEmail, comment, now = Date.now() } = input;
  const db = getDb();
  const dispute = await getFeeDispute(id);
  if (!dispute) return null;
  const [row] = await db.select().from(deals).where(eq(deals.id, dispute.dealId)).limit(1);
  if (!row) return null;
  const next = resolveDispute(JSON.parse(row.data) as Deal, { stageId: dispute.stageId, disputeId: id, decision }, now);
  if (typeof next === "string") return next;
  const stage = next.stages.find((item) => item.id === dispute.stageId);
  if (!stage) return "Етапу не знайдено.";
  const unchanged = and(eq(deals.id, row.id), eq(deals.updatedAt, row.updatedAt));
  const sameRevision = sql`exists (select 1 from ${deals} where ${unchanged})`;
  const close = db
    .update(feeDisputes)
    .set({ status: decision, decidedAt: now, decidedByEmail: adminEmail, decideComment: comment })
    .where(and(eq(feeDisputes.id, id), eq(feeDisputes.status, "open"), sameRevision));
  // Далі пишемо лише разом із цим рішенням: другий модератор свого не додасть.
  const decided = sql`exists (select 1 from ${feeDisputes} where ${feeDisputes.id} = ${id} and ${feeDisputes.status} = ${decision} and ${feeDisputes.decidedAt} = ${now})`;
  const update = db
    .update(deals)
    .set({ status: next.status, data: JSON.stringify(next), updatedAt: stampAfter(row, now) })
    .where(and(unchanged, decided))
    .returning({ id: deals.id });
  // Скасування нарахування, якщо воно вже в журналі. Без invoiceId: з ним коригування означає повернення оплати банком.
  const reverse = db
    .insert(feeEntries)
    .select(
      db
        .select({
          id: sql<string>`${`${VOID_ENTRY_PREFIX}${id}`}`.as("id"),
          userId: feeEntries.userId,
          kind: sql<string>`${"adjustment"}`.as("kind"),
          amount: sql<number>`-${feeEntries.amount}`.as("amount"),
          dealId: feeEntries.dealId,
          stageId: feeEntries.stageId,
          round: feeEntries.round,
          rateBp: feeEntries.rateBp,
          baseAmount: feeEntries.baseAmount,
          invoiceId: sql<null>`NULL`.as("invoice_id"),
          note: sql<string>`${"Модератор: платежу не було"}`.as("note"),
          createdBy: sql<string>`${adminEmail}`.as("created_by"),
          createdAt: sql<number>`${now}`.as("created_at"),
        })
        .from(feeEntries)
        .where(and(eq(feeEntries.dealId, dispute.dealId), eq(feeEntries.stageId, dispute.stageId), eq(feeEntries.round, dispute.round), eq(feeEntries.kind, "accrual"), sameRevision, decided)),
    )
    .onConflictDoNothing();
  const results = decision === "not_paid" ? await db.batch([close, reverse, update]) : await db.batch([close, update]);
  if ((results[results.length - 1] as { id: string }[]).length === 0) return DEAL_CONFLICT;
  const booked = decision === "paid" ? await bookDueFees(row.id, now) : null;
  return { deal: booked ?? next, stage, ownerUserId: row.ownerUserId };
};
