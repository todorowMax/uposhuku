import { sql } from "drizzle-orm";
import { managedPerformers, users } from "@/db/schema";
import { organicUser } from "@/lib/server/admin-stats";
import { getDb } from "@/lib/server/db";
import type { AnalyticsPeriod } from "@/lib/telemetry/analytics-report";

const DAY = 86_400_000;

export namespace GrowthRequestResponsesTypes {
  export type Totals = { created: number; eligible: number; answeredWithinDay: number; recent: number; recentAnswered: number };
  export type Result = { since: number; until: number } & ({ state: "ready"; data: Totals } | { state: "failed" });
}

export const getRequestResponseControl = async (days: AnalyticsPeriod, now: number): Promise<GrowthRequestResponsesTypes.Result> => {
  const range = { since: now - days * DAY, until: now };
  const matureAt = now - DAY;
  try {
    const [data] = await getDb().all<GrowthRequestResponsesTypes.Totals>(sql`
      with organic_requests as (
        select r.created_at, (
          select min(x.created_at) from responses x
          where x.request_id = r.id and x.created_at >= r.created_at and x.created_at <= ${now}
        ) as first_response_at
        from requests r
        inner join ${users} on ${users.id} = r.user_id
        left join ${managedPerformers} on ${managedPerformers.userId} = ${users.id}
        where ${organicUser} and r.hidden_at is null and r.created_at >= ${range.since} and r.created_at <= ${now}
      )
      select count(*) as created,
        count(*) filter (where created_at <= ${matureAt}) as eligible,
        count(*) filter (where created_at <= ${matureAt} and first_response_at <= created_at + ${DAY}) as answeredWithinDay,
        count(*) filter (where created_at > ${matureAt}) as recent,
        count(*) filter (where created_at > ${matureAt} and first_response_at is not null) as recentAnswered
      from organic_requests
    `);
    if (data) return { ...range, state: "ready", data };
  } catch {
    return { ...range, state: "failed" };
  }
  return { ...range, state: "failed" };
};
