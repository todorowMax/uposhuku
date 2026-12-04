import { sql } from "drizzle-orm";
import { payments } from "@/db/schema";

/** Порядок проведення грошей у базі, навіть коли запит до банку почався раніше за інший запис. */
export const nextPlacementLedgerTime = (userId: string, now: number) => sql<number>`
  max(${now}, (
    select coalesce(max(${payments.createdAt}), 0) + 1
    from ${payments} where ${payments.userId} = ${userId}
  ))
`;
