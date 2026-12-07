import { sql } from "drizzle-orm";
import { managedPerformers, users } from "@/db/schema";
import { isDraftSourceId } from "@/lib/requests/draft-value";
import { organicUser } from "@/lib/server/admin-stats";
import { getDb } from "@/lib/server/db";
import { telemetryConfig } from "@/lib/telemetry/server";
import type { AnalyticsPeriod } from "@/lib/telemetry/analytics-report";

const DAY = 86_400_000;
export const DRAFT_STEPS = ["draft_link_loaded", "draft_link_applied", "draft_link_submit_started", "draft_link_auth_required", "draft_link_auth_failed", "draft_link_publish_reached", "draft_link_publish_failed"] as const;
export type DraftStep = (typeof DRAFT_STEPS)[number];
export const DRAFT_REASONS = ["email_send", "email_code", "phone_required", "fee_overdue", "publish_error"] as const;
export type DraftReason = (typeof DRAFT_REASONS)[number];
export type DraftControlRow = { sourceId: string; steps: Partial<Record<DraftStep, number>>; reasons: Partial<Record<DraftReason, number>>; publications: number };
export type DraftControlResult = { state: "ready"; rows: DraftControlRow[] } | { state: "unavailable" | "failed" };

export const buildDraftControl = async (telemetry: D1Database, days: AnalyticsPeriod, now = Date.now()): Promise<DraftControlRow[]> => {
  const since = now - days * DAY;
  const events = await telemetry.prepare(`SELECT json_extract(props, '$.draft_source_id') AS sourceId, name, COUNT(DISTINCT session_id) AS sessions
    FROM events WHERE ts >= ? AND ts <= ? AND internal = 0 AND source = 'client' AND json_valid(props)
    AND name IN (${DRAFT_STEPS.map(() => "?").join(", ")}) GROUP BY sourceId, name`).bind(since, now, ...DRAFT_STEPS).all<{ sourceId: unknown; name: DraftStep; sessions: number }>();
  const reasons = await telemetry.prepare(`SELECT json_extract(props, '$.draft_source_id') AS sourceId,
    json_extract(props, '$.reason') AS reason, COUNT(DISTINCT session_id) AS sessions
    FROM events WHERE ts >= ? AND ts <= ? AND internal = 0 AND source = 'client' AND json_valid(props)
    AND ((name = 'draft_link_auth_failed' AND json_extract(props, '$.reason') IN ('email_send', 'email_code'))
      OR (name = 'draft_link_publish_failed' AND json_extract(props, '$.reason') IN ('phone_required', 'fee_overdue', 'publish_error')))
    GROUP BY sourceId, reason`).bind(since, now).all<{ sourceId: unknown; reason: DraftReason; sessions: number }>();
  const publications = await getDb().all<{ sourceId: string; count: number }>(sql`
    select draft_source_id as sourceId, count(*) as count from requests
    where draft_source_id is not null and created_at >= ${since} and created_at <= ${now}
    group by draft_source_id
  `);
  const rows = new Map<string, DraftControlRow>();
  const get = (sourceId: string) => {
    let row = rows.get(sourceId);
    if (!row) { row = { sourceId, steps: {}, reasons: {}, publications: 0 }; rows.set(sourceId, row); }
    return row;
  };
  for (const event of events.results) {
    if (typeof event.sourceId === "string" && isDraftSourceId(event.sourceId)) get(event.sourceId).steps[event.name] = Number(event.sessions);
  }
  for (const reason of reasons.results) {
    if (typeof reason.sourceId === "string" && isDraftSourceId(reason.sourceId) && DRAFT_REASONS.includes(reason.reason)) {
      get(reason.sourceId).reasons[reason.reason] = Number(reason.sessions);
    }
  }
  for (const publication of publications) {
    if (isDraftSourceId(publication.sourceId)) get(publication.sourceId).publications = Number(publication.count);
  }
  return [...rows.values()].sort((a, b) => a.sourceId.localeCompare(b.sourceId));
};

export const getDraftControl = async (days: AnalyticsPeriod, now = Date.now()): Promise<DraftControlResult> => {
  const db = telemetryConfig.db();
  if (!db) return { state: "unavailable" };
  try { return { state: "ready", rows: await buildDraftControl(db, days, now) }; }
  catch { return { state: "failed" }; }
};

export type QueueRow = { id: string; tags: string; noResponses: boolean; lateResponses: boolean; noSelection: boolean };
export type GrowthQueue = { total: number; noResponses: number; lateResponses: number; noSelection: number; rows: QueueRow[] };
export const getGrowthQueue = async (days: AnalyticsPeriod, now = Date.now()): Promise<GrowthQueue> => {
  const rows = await getDb().all<{ id: string; tags: string | null; responseCount: number; earlyCount: number; selectedCount: number }>(sql`
    select r.id,
      (select group_concat(label, ', ') from request_tags t where t.request_id = r.id) as tags,
      (select count(*) from responses x where x.request_id = r.id and x.created_at <= ${now}) as responseCount,
      (select count(*) from responses x where x.request_id = r.id and x.created_at <= r.created_at + ${2 * DAY}) as earlyCount,
      (select count(*) from responses x where x.request_id = r.id and x.created_at <= ${now} and x.status in ('shortlisted', 'chosen')) as selectedCount
    from requests r
    inner join ${users} on ${users.id} = r.user_id
    left join ${managedPerformers} on ${managedPerformers.userId} = ${users.id}
    where ${organicUser} and r.status = 'open' and r.hidden_at is null
      and r.created_at >= ${now - days * DAY} and r.created_at <= ${now - 2 * DAY}
    order by r.created_at desc, r.id
  `);
  const result: GrowthQueue = { total: rows.length, noResponses: 0, lateResponses: 0, noSelection: 0, rows: [] };
  for (const row of rows) {
    const noResponses = row.responseCount === 0;
    const lateResponses = row.responseCount > 0 && row.earlyCount === 0;
    const noSelection = row.responseCount > 0 && row.selectedCount === 0;
    if (noResponses) result.noResponses++;
    if (lateResponses) result.lateResponses++;
    if (noSelection) result.noSelection++;
    if ((noResponses || lateResponses || noSelection) && result.rows.length < 50) result.rows.push({ id: row.id, tags: row.tags ?? "", noResponses, lateResponses, noSelection });
  }
  return result;
};
