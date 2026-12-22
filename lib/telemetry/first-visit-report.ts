import type { AnalyticsPeriod } from "./analytics-report";
import { summarizeActions, type FirstVisitActionTypes } from "./first-visit-actions";
import { loadFirstVisitSessions } from "./first-visit-data";
import { summarizeSpeed, type FirstVisitSpeedTypes } from "./first-visit-speed";
import { telemetryConfig } from "./server";

const DAY = 86_400_000;

export namespace FirstVisitReportTypes {
  export type Report = {
    since: number;
    until: number;
    speed: FirstVisitSpeedTypes.Group[];
    actions: FirstVisitActionTypes.Steps;
    searches: FirstVisitActionTypes.Search[];
    profileSources: FirstVisitActionTypes.ProfileSources;
  };
  export type Result = { state: "ready"; data: Report } | { state: "unavailable" | "failed" };
}

export const buildFirstVisitReport = async (db: D1Database, days: AnalyticsPeriod, now: number): Promise<FirstVisitReportTypes.Report> => {
  const since = now - days * DAY;
  const sessions = await loadFirstVisitSessions(db, { since, until: now });
  return { since, until: now, speed: summarizeSpeed(sessions), ...summarizeActions(sessions) };
};

export const getFirstVisitReport = async (days: AnalyticsPeriod, now: number): Promise<FirstVisitReportTypes.Result> => {
  const db = telemetryConfig.db();
  if (!db) return { state: "unavailable" };
  try { return { state: "ready", data: await buildFirstVisitReport(db, days, now) }; }
  catch { return { state: "failed" }; }
};
