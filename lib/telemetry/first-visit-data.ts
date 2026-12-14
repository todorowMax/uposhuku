import { isDraftSourceId } from "@/lib/requests/draft-value";
import { EVENTS } from "./events";
import type { FirstVisitTypes } from "./first-visit.types";

const VISIT_EVENTS = [
  EVENTS.firstVisitOpened, EVENTS.composerReady, EVENTS.performersReady, EVENTS.mapReady, EVENTS.mapFallback, EVENTS.webVital,
  EVENTS.composerInputStarted, EVENTS.firstVisitFilter, EVENTS.explicitSearchStarted, EVENTS.searchResultsShown, EVENTS.resultsListOpened,
  EVENTS.performerProfileOpened, EVENTS.performerCtaClicked, EVENTS.requestSubmitClicked, EVENTS.requestPublishConfirmed, EVENTS.draftLinkApplied,
];

type EventRow = {
  ts: number;
  name: string;
  sessionId: string;
  path: string | null;
  release: string | null;
  device: string | null;
  props: string | null;
};

export namespace FirstVisitDataTypes {
  export type Window = { since: number; until: number };
  export type Event = Omit<EventRow, "props"> & { props: Record<string, unknown> };
  export type View = { started: Event; kind: FirstVisitTypes.VisitKind; events: Event[] };
  export type Session = { views: View[]; draftAppliedAt: number | null };
}

const readProps = (props: string | null): Record<string, unknown> => {
  if (!props) return {};
  try {
    const value: unknown = JSON.parse(props);
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
};

const viewId = (props: Record<string, unknown>) =>
  typeof props.view_id === "string" && /^[\w-]{6,32}$/.test(props.view_id) ? props.view_id : null;

const isVisitKind = (value: unknown): value is FirstVisitTypes.VisitKind => value === "navigation" || value === "route";

const sequence = (event: FirstVisitDataTypes.Event) =>
  typeof event.props.view_seq === "number" && Number.isSafeInteger(event.props.view_seq) ? event.props.view_seq : -1;

const readSessions = (rows: EventRow[]): Map<string, FirstVisitDataTypes.Event[]> => {
  const sessions = new Map<string, FirstVisitDataTypes.Event[]>();
  for (const { props, ...row } of rows) {
    const bucket = sessions.get(row.sessionId) ?? [];
    bucket.push({ ...row, props: readProps(props) });
    sessions.set(row.sessionId, bucket);
  }
  return sessions;
};

const reconstructSession = (events: FirstVisitDataTypes.Event[]): FirstVisitDataTypes.Session => {
  const candidates = new Map<string, FirstVisitDataTypes.View>();
  for (const event of events) {
    const id = viewId(event.props);
    if (!id || candidates.has(id) || event.name !== EVENTS.firstVisitOpened || !isVisitKind(event.props.view_kind)) continue;
    if (event.path !== "/" && event.path !== "/draft-request") continue;
    candidates.set(id, { started: event, kind: event.props.view_kind, events: [] });
  }
  const views = [...candidates.values()];
  for (const event of events) {
    const id = viewId(event.props);
    const view = id ? candidates.get(id) : undefined;
    if (!view || event.name === EVENTS.firstVisitOpened || sequence(event) < 1) continue;
    view.events.push(event);
  }
  for (const view of views) view.events.sort((a, b) => sequence(a) - sequence(b) || a.ts - b.ts);
  const entryTs = views[0]?.started.ts ?? Infinity;
  const draftAppliedAt = events.find((event) =>
    event.name === EVENTS.draftLinkApplied && event.ts >= entryTs && isDraftSourceId(event.props.draft_source_id)
  )?.ts ?? null;
  return { views, draftAppliedAt };
};

export const loadFirstVisitSessions = async (db: D1Database, { since, until }: FirstVisitDataTypes.Window) => {
  const result = await db.prepare(`
    SELECT ts, name, session_id AS sessionId, path, release, device, props
    FROM events
    WHERE ts >= ? AND ts <= ? AND internal = 0 AND source = 'client' AND session_id != 'server'
      AND name IN (${VISIT_EVENTS.map(() => "?").join(", ")})
    ORDER BY ts, received_at, rowid
  `).bind(since, until, ...VISIT_EVENTS).all<EventRow>();
  if (!result.success) throw new Error("Unable to read first visit events");
  return [...readSessions(result.results).values()].map(reconstructSession).filter(({ views }) => views.length > 0);
};
