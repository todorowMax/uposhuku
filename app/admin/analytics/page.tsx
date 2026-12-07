import type { Metadata } from "next";
import Link from "next/link";
import { AnalyticsReportView } from "@/components/admin/analytics/analytics-report-view";
import { GrowthControl } from "@/components/admin/analytics/growth-control";
import { getDraftControl, getGrowthQueue } from "@/lib/server/growth-control";
import { DraftPublications } from "@/components/admin/analytics/draft-publications";
import { getDraftPublications } from "@/lib/server/request-draft-publications";
import { requireAdminPage } from "@/lib/server/admin-page";
import { ANALYTICS_PERIODS, getAnalytics, parsePeriod } from "@/lib/telemetry/analytics-report";

export const metadata: Metadata = { title: "Аналітика · Findlyfy" };

const AdminAnalyticsPage = async ({ searchParams }: { searchParams: Promise<{ days?: string }> }) => {
  await requireAdminPage();
  const days = parsePeriod((await searchParams).days);
  const [result, draftPublications, drafts, queue] = await Promise.all([
    getAnalytics(days),
    getDraftPublications(days).catch(() => null),
    getDraftControl(days),
    getGrowthQueue(days).catch(() => null),
  ]);

  return (
    <>
      <h1 className="adm-title">Аналітика Findlyfy</h1>
      <nav className="adm-tabs" aria-label="Період">
        {ANALYTICS_PERIODS.map((period) => (
          <Link key={period} href={`/admin/analytics?days=${period}`} prefetch={false} data-active={period === days ? "" : undefined} aria-current={period === days ? "page" : undefined}>
            {period} днів
          </Link>
        ))}
      </nav>
      <GrowthControl drafts={drafts} queue={queue} />
      <DraftPublications groups={draftPublications} days={days} />
      {result.state === "unavailable" && <p className="adm-empty">База телеметрії не підключена в цьому середовищі.</p>}
      {result.state === "failed" && <p className="adm-empty">Не вдалося прочитати події. Спробуйте оновити сторінку.</p>}
      {result.state === "ready" && <AnalyticsReportView report={result.data} />}
    </>
  );
};

export default AdminAnalyticsPage;
