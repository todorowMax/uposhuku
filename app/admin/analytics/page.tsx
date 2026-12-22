import type { Metadata } from "next";
import Link from "next/link";
import { AnalyticsReportView } from "@/components/admin/analytics/analytics-report-view";
import { FirstVisitActionsView } from "@/components/admin/analytics/first-visit-actions";
import { FirstVisitSpeedView } from "@/components/admin/analytics/first-visit-speed";
import { GrowthControl } from "@/components/admin/analytics/growth-control";
import { RequestResponseControl } from "@/components/admin/analytics/request-response-control";
import { DraftPublications } from "@/components/admin/analytics/draft-publications";
import { requireAdminPage } from "@/lib/server/admin-page";
import { getAnalyticsOverview } from "@/lib/server/analytics-overview";
import { ANALYTICS_PERIODS, parsePeriod } from "@/lib/telemetry/analytics-report";

export const metadata: Metadata = { title: "Аналітика · Findlyfy" };

const AdminAnalyticsPage = async ({ searchParams }: { searchParams: Promise<{ days?: string }> }) => {
  await requireAdminPage();
  const days = parsePeriod((await searchParams).days);
  const { result, draftPublications, drafts, queue, firstVisit, requestControl } = await getAnalyticsOverview(days);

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
      {firstVisit.state === "ready" && (
        <>
          <FirstVisitSpeedView since={firstVisit.data.since} until={firstVisit.data.until} groups={firstVisit.data.speed} />
          <FirstVisitActionsView report={firstVisit.data} />
        </>
      )}
      {firstVisit.state === "unavailable" && <p className="adm-empty">Статистика першого відвідування недоступна в цьому середовищі.</p>}
      {firstVisit.state === "failed" && <p className="adm-empty">Не вдалося завантажити статистику першого відвідування.</p>}
      <RequestResponseControl result={requestControl} />
      <GrowthControl drafts={drafts} queue={queue} />
      <DraftPublications groups={draftPublications} days={days} />
      {result.state === "unavailable" && <p className="adm-empty">База телеметрії не підключена в цьому середовищі.</p>}
      {result.state === "failed" && <p className="adm-empty">Не вдалося прочитати події. Спробуйте оновити сторінку.</p>}
      {result.state === "ready" && <AnalyticsReportView report={result.data} />}
    </>
  );
};

export default AdminAnalyticsPage;
