import { sql } from "drizzle-orm";
import type { AnalyticsPeriod } from "@/lib/telemetry/analytics-report";
import { getDb } from "./db";

const DAY_MS = 86_400_000;
const LINK_LIMIT = 50;
const REQUEST_ID_LIMIT = 5;

export interface DraftPublicationGroup {
  sourceId: string;
  replyRef: string | null;
  count: number;
  requestIds: string[];
}

export const getDraftPublications = async (days: AnalyticsPeriod, now = Date.now()) => {
  const rows = await getDb().all<{
    sourceId: string; replyRef: string | null; count: number; requestId: string;
  }>(sql`
    with publications as (
      select id, draft_source_id, draft_reply_ref, created_at,
        row_number() over (partition by draft_source_id order by created_at desc, id desc) as position,
        count(*) over (partition by draft_source_id) as publication_count
      from requests
      where draft_source_id is not null and created_at >= ${now - days * DAY_MS} and created_at <= ${now}
    ), latest_sources as (
      select draft_source_id, created_at
      from publications where position = 1
      order by created_at desc, draft_source_id
      limit ${LINK_LIMIT}
    )
    select p.id as requestId, p.draft_source_id as sourceId, p.draft_reply_ref as replyRef, p.publication_count as count
    from publications p join latest_sources l using (draft_source_id)
    where p.position <= ${REQUEST_ID_LIMIT}
    order by l.created_at desc, p.draft_source_id, p.position
  `);
  const groups = new Map<string, DraftPublicationGroup>();
  for (const { sourceId, replyRef, count, requestId } of rows) {
    const group = groups.get(sourceId);
    if (group) group.requestIds.push(requestId);
    else groups.set(sourceId, { sourceId, replyRef, count, requestIds: [requestId] });
  }
  return [...groups.values()];
};
