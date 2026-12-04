// lib/telemetry/analytics-report.ts
//
// Звіт «Аналітика» для адмінки: читає `events` з бази телеметрії. Три групи
// запитів: за днями, за сесіями (джерела, країни, пристрої) і за подіями.
// Свої сесії (`internal`) і боти (відсіяні на вході) не рахуються.
//
// Посетитель = `user_id`, інакше `anon_id` (лише зі згодою), інакше `session_id`.
// Без згоди це кількість сесій, тож повторні візити можуть рахуватися двічі.
// Реферер і UTM лежать лише на першій пачці завантаження сторінки, тому
// джерело сесії беремо агрегатом по всіх її рядках.

import { funnelSql, KYIV_OFFSET_HOURS } from "@/kit/telemetry/core/reports";
import { telemetryConfig } from "./server";
import { CUSTOMER_FUNNEL, PERFORMER_FUNNEL } from "./reports";
import { classifySource, SOCIAL_CHANNELS, type TrafficChannel } from "./traffic-source";

const DAY = 86_400_000;
export const ANALYTICS_PERIODS = [7, 30] as const;
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];

export const parsePeriod = (value: unknown): AnalyticsPeriod => (value === "30" ? 30 : 7);

const VISITOR = "COALESCE(user_id, anon_id, session_id)";
/** Дії, за якими соцмережа вважається «живою»: людина щось зробила, а не лише подивилась. */
export const SOCIAL_ACTIONS = ["composer_focused", "request_submit_clicked", "auth_started", "chat_opened", "performer_cta_clicked"] as const;

export interface DayPoint { day: string; views: number; visitors: number; actions: number }
export interface SourceRow { channel: TrafficChannel; label: string; sessions: number; visitors: number }
export interface ReferrerRow { label: string; sessions: number }
export interface PageRow { path: string; views: number; visitors: number }
export interface CountRow { label: string; sessions: number }
export interface EventRow { name: string; events: number; people: number; server: boolean }
export interface FunnelStep { event: string; people: number }
export interface SocialRow { channel: TrafficChannel; sessions: number; visitors: number; actions: Record<string, number> }
export interface Totals { views: number; visitors: number; sessions: number; actions: number }

export interface AnalyticsReport {
  days: AnalyticsPeriod;
  totals: Totals;
  daily: DayPoint[];
  sources: SourceRow[];
  referrers: ReferrerRow[];
  utm: ReferrerRow[];
  pages: PageRow[];
  countries: CountRow[];
  devices: CountRow[];
  events: EventRow[];
  customerFunnel: FunnelStep[];
  performerFunnel: FunnelStep[];
  social: SocialRow[];
}

export type AnalyticsResult = { state: "ready"; data: AnalyticsReport } | { state: "unavailable" } | { state: "failed" };

/** Адреси з ідентифікаторами в один рядок: `/p/abc123` -> `/p/[id]`. */
export const normalizePath = (path: string | null | undefined): string => {
  const clean = (path ?? "/").split("?")[0].split("#")[0] || "/";
  if (/^\/p\/[^/]+/.test(clean)) return "/p/[id]";
  if (/^\/zapyt\/[^/]+/.test(clean)) return "/zapyt/[id]";
  if (/^\/poslugy\/[^/]+\/[^/]+/.test(clean)) return "/poslugy/[tag]/[city]";
  if (/^\/poslugy\/[^/]+/.test(clean)) return "/poslugy/[tag]";
  return clean.length > 1 ? clean.replace(/\/$/, "") : "/";
};

type Row = Record<string, unknown>;
const num = (value: unknown) => Number(value ?? 0) || 0;

/** Київська доба для мітки часу: ключ `YYYY-MM-DD`. */
const kyivDay = (ts: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Kyiv", year: "numeric", month: "2-digit", day: "2-digit" }).format(ts);

/** Дні без подій теж потрібні: графік без дір. */
export const fillDays = (points: DayPoint[], days: number, now: number): DayPoint[] => {
  const byDay = new Map(points.map((point) => [point.day, point]));
  const result: DayPoint[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const day = kyivDay(now - i * DAY);
    result.push(byDay.get(day) ?? { day, views: 0, visitors: 0, actions: 0 });
  }
  return result;
};

const top = <T,>(items: T[], limit: number) => items.slice(0, limit);

/** Джерела, рефереры, UTM, країни й пристрої з рядків сесій. */
const aggregateSessions = (rows: Row[]) => {
  const sources = new Map<string, SourceRow>();
  const referrers = new Map<string, number>();
  const utm = new Map<string, number>();
  const countries = new Map<string, number>();
  const devices = new Map<string, number>();
  const bump = (map: Map<string, number>, key: string, by: number) => map.set(key, (map.get(key) ?? 0) + by);
  for (const row of rows) {
    const sessions = num(row.sessions);
    const source = classifySource(row.utm as string | null, row.ref as string | null);
    const key = `${source.channel}:${source.label}`;
    const entry = sources.get(key) ?? { channel: source.channel, label: source.label, sessions: 0, visitors: 0 };
    entry.sessions += sessions;
    entry.visitors += num(row.visitors);
    sources.set(key, entry);
    if (row.ref) bump(referrers, String(row.ref), sessions);
    if (row.utm) bump(utm, String(row.utm), sessions);
    bump(countries, row.country ? String(row.country) : "—", sessions);
    bump(devices, row.device ? String(row.device) : "—", sessions);
  }
  return { sources, referrers, utm, countries, devices };
};

export const buildAnalytics = async (db: D1Database, days: AnalyticsPeriod, now = Date.now()): Promise<AnalyticsReport> => {
  const since = now - days * DAY;
  const offset = `'+${KYIV_OFFSET_HOURS(now)} hours'`;
  const base = "ts >= ? AND internal = 0";
  const all = async (sql: string, ...binds: unknown[]) => (await db.prepare(sql).bind(...binds).all<Row>()).results;

  /* Сесії: джерело з будь-якого рядка сесії, пристрій і країна з першої події. */
  const sessionsCte =
    `WITH s AS (SELECT session_id, MAX(${VISITOR}) AS visitor, MAX(utm_source) AS utm, MAX(referrer) AS ref, MAX(country) AS country, MAX(device) AS device ` +
    `FROM events WHERE ${base} AND source = 'client' GROUP BY session_id)`;
  const keys = SOCIAL_ACTIONS.map((name) => `'${name}'`).join(", ");

  const [daily, totals, sessionRows, pages, eventRows, customer, performer, socialActions] = await Promise.all([
    all(
      `SELECT date(datetime(ts/1000, 'unixepoch', ${offset})) AS day, ` +
        `SUM(name = 'page_view') AS views, COUNT(DISTINCT CASE WHEN name = 'page_view' THEN ${VISITOR} END) AS visitors, SUM(name != 'page_view') AS actions ` +
        `FROM events WHERE ${base} GROUP BY day`,
      since
    ),
    all(
      `SELECT SUM(name = 'page_view') AS views, COUNT(DISTINCT CASE WHEN name = 'page_view' THEN ${VISITOR} END) AS visitors, ` +
        `COUNT(DISTINCT CASE WHEN name = 'page_view' THEN session_id END) AS sessions, SUM(name != 'page_view') AS actions FROM events WHERE ${base}`,
      since
    ),
    all(
      `${sessionsCte} SELECT utm, ref, country, device, COUNT(*) AS sessions, COUNT(DISTINCT visitor) AS visitors FROM s GROUP BY utm, ref, country, device`,
      since
    ),
    all(`SELECT path, COUNT(*) AS views, COUNT(DISTINCT ${VISITOR}) AS visitors FROM events WHERE ${base} AND name = 'page_view' GROUP BY path ORDER BY views DESC LIMIT 500`, since),
    all(`SELECT name, COUNT(*) AS events, COUNT(DISTINCT ${VISITOR}) AS people, MAX(source = 'server') AS server FROM events WHERE ${base} AND name != 'page_view' GROUP BY name ORDER BY events DESC LIMIT 40`, since),
    all(funnelSql(CUSTOMER_FUNNEL, days, now)),
    all(funnelSql(PERFORMER_FUNNEL, days, now)),
    all(
      `${sessionsCte} SELECT s.utm AS utm, s.ref AS ref, e.name AS name, COUNT(DISTINCT s.session_id) AS sessions FROM events e JOIN s ON s.session_id = e.session_id ` +
        `WHERE e.ts >= ? AND e.internal = 0 AND e.source = 'client' AND e.name IN (${keys}) GROUP BY s.utm, s.ref, e.name`,
      since,
      since
    ),
  ]);

  const { sources, referrers, utm, countries, devices } = aggregateSessions(sessionRows);
  const ranked = (map: Map<string, number>, limit: number): CountRow[] =>
    top([...map.entries()].sort((a, b) => b[1] - a[1]).map(([label, sessions]) => ({ label, sessions })), limit);

  const pageMap = new Map<string, PageRow>();
  for (const row of pages) {
    const path = normalizePath(row.path as string | null);
    const entry = pageMap.get(path) ?? { path, views: 0, visitors: 0 };
    entry.views += num(row.views);
    entry.visitors += num(row.visitors); // у межах групи сума наближена: один і той самий візитор міг бути на двох адресах
    pageMap.set(path, entry);
  }

  /* Соцмережі: сесії з джерел-соцмереж плюс «Прямий захід» і «Пошук» для порівняння. */
  const social = new Map<TrafficChannel, SocialRow>();
  const shown: TrafficChannel[] = [...SOCIAL_CHANNELS, "search", "direct"];
  for (const entry of sources.values()) {
    if (!shown.includes(entry.channel)) continue;
    const row = social.get(entry.channel) ?? { channel: entry.channel, sessions: 0, visitors: 0, actions: {} };
    row.sessions += entry.sessions;
    row.visitors += entry.visitors;
    social.set(entry.channel, row);
  }
  for (const row of socialActions) {
    const channel = classifySource(row.utm as string | null, row.ref as string | null).channel;
    const target = social.get(channel);
    if (target) target.actions[String(row.name)] = (target.actions[String(row.name)] ?? 0) + num(row.sessions);
  }

  const steps = (rows: Row[]): FunnelStep[] => rows.map((row) => ({ event: String(row.event), people: num(row.people) }));
  const total = totals[0] ?? {};
  return {
    days,
    totals: { views: num(total.views), visitors: num(total.visitors), sessions: num(total.sessions), actions: num(total.actions) },
    daily: fillDays(daily.map((row) => ({ day: String(row.day), views: num(row.views), visitors: num(row.visitors), actions: num(row.actions) })), days, now),
    sources: [...sources.values()].sort((a, b) => b.sessions - a.sessions).slice(0, 20),
    referrers: ranked(referrers, 15),
    utm: ranked(utm, 15),
    pages: top([...pageMap.values()].sort((a, b) => b.views - a.views), 15),
    countries: ranked(countries, 10),
    devices: ranked(devices, 5),
    events: eventRows.map((row) => ({ name: String(row.name), events: num(row.events), people: num(row.people), server: num(row.server) === 1 })),
    customerFunnel: steps(customer),
    performerFunnel: steps(performer),
    social: [...social.values()].sort((a, b) => b.sessions - a.sessions),
  };
};

export const getAnalytics = async (days: AnalyticsPeriod, now = Date.now()): Promise<AnalyticsResult> => {
  const db = telemetryConfig.db();
  if (!db) return { state: "unavailable" };
  try {
    return { state: "ready", data: await buildAnalytics(db, days, now) };
  } catch {
    return { state: "failed" };
  }
};
