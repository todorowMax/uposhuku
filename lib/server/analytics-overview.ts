import { getAnalytics, type AnalyticsPeriod } from "@/lib/telemetry/analytics-report";
import { getFirstVisitReport } from "@/lib/telemetry/first-visit-report";
import { getDraftControl, getGrowthQueue } from "./growth-control";
import { getRequestResponseControl } from "./growth-request-responses";
import { getDraftPublications } from "./request-draft-publications";

export const getAnalyticsOverview = async (days: AnalyticsPeriod, now = Date.now()) => {
  const [result, draftPublications, drafts, queue, firstVisit, requestControl] = await Promise.all([
    getAnalytics(days, now),
    getDraftPublications(days, now).catch(() => null),
    getDraftControl(days, now),
    getGrowthQueue(days, now).catch(() => null),
    getFirstVisitReport(days, now),
    getRequestResponseControl(days, now),
  ]);
  return { result, draftPublications, drafts, queue, firstVisit, requestControl };
};
