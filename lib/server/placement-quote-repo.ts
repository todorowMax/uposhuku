import { sql } from "drizzle-orm";
import { effectivePlacementTier, MIN_PAYMENT, placementTopUp, quote, tierFor, type PaidTier } from "@/lib/placement/pricing";
import { getDb } from "./db";

type QuoteInputs = [paid: number, granted: PaidTier | null, otherPayments: number[]];

/** Вхід котировки — баланс власника, ручний рівень і впорядковані баланси конкурентів. */
export const placementQuoteStamp = (userId: string) => sql<string>`
  with totals as (
    select user_id, sum(amount) as total from payments group by user_id
  )
  select json_array(
    max(0, coalesce((select total from totals where user_id = ${userId}), 0)),
    (select tier from placement_grants where user_id = ${userId} order by id desc limit 1),
    json((select json_group_array(total) from (select total from totals where user_id <> ${userId} and total >= ${MIN_PAYMENT} order by total)))
  )
`;

export const getPlacementQuote = async (userId: string, target: PaidTier) => {
  const snapshot = await getDb().get<{ stamp: string }>(sql`select (${placementQuoteStamp(userId)}) as stamp`);
  if (!snapshot) throw new Error("Не вдалося прочитати котировку розміщення");
  const [paid, granted, others] = JSON.parse(snapshot.stamp) as QuoteInputs;
  const prices = quote(others);
  return { stamp: snapshot.stamp, tier: effectivePlacementTier(tierFor(paid, prices), granted), amount: placementTopUp(target, paid, prices) };
};
