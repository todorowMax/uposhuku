// lib/server/fee-dispute-repo.ts
//
// Спори щодо комісії за фактом (D1; правила в lib/fees/marks.ts). Стан спору живе в етапі угоди, а причина й рішення
// в таблиці fee_disputes. Обидва записи йдуть одним batch і лише для прочитаної ревізії угоди: гонку зі скасуванням
// позначки, дією другої сторони чи записом комісії виграє хтось один.

import { and, eq, sql } from "drizzle-orm";
import { deals, feeDisputes } from "@/db/schema";
import { checkDisputeReason, withOpenDispute } from "@/lib/fees/marks";
import { performerIdOf } from "@/lib/deals/parties";
import type { Deal, DealStage, FeeSide } from "@/lib/deals/types";
import { getDb } from "./db";
import { DEAL_CONFLICT } from "./deal-repo";
import { stampAfter } from "./deal-revision";

export type StoredFeeDispute = typeof feeDisputes.$inferSelect;

export namespace FeeDisputeTypes {
  export type Opened = { deal: Deal; stage: DealStage; ownerUserId: string; disputeId: string; side: FeeSide };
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
          customerUserId: deals.ownerUserId,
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
