import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAdmin } from "@/lib/server/admin";
import { errorFilterLabel, errorJournalHref, parseErrorFilters } from "@/lib/telemetry/error-filters";
import type { ErrorFiltersTypes } from "@/lib/telemetry/error-filters";
import { ERROR_GROUP_LIMIT, listErrorGroups } from "@/lib/telemetry/error-journal";
import { ErrorFilterMenu } from "./error-filter-menu";
import { ErrorTime } from "./error-time";
import { JournalFeedback } from "./journal-feedback";

export const metadata: Metadata = { title: "Журнал помилок · Findlyfy" };

const NUMBER = new Intl.NumberFormat("uk-UA");

const AdminErrorsPage = async ({ searchParams }: { searchParams: Promise<ErrorFiltersTypes.Params> }) => {
  if (!(await getAdmin())) notFound();
  const filters = parseErrorFilters(await searchParams);
  const result = await listErrorGroups(filters);

  return (
    <>
      <h1 className="adm-title">Журнал помилок</h1>
      <div className="flex flex-wrap gap-2">
        <ErrorFilterMenu filter="period" filters={filters} />
        <ErrorFilterMenu filter="source" filters={filters} />
        <ErrorFilterMenu filter="level" filters={filters} />
        <ErrorFilterMenu filter="status" filters={filters} />
      </div>
      {result.state !== "ready" && <JournalFeedback state={result.state} href={errorJournalHref(filters)} />}
      {result.state === "ready" && result.data.groups.length === 0 && (
        <p className="adm-empty">За цими фільтрами немає записів.</p>
      )}
      {result.state === "ready" && result.data.truncated && (
        <p className="adm-item-meta">Показано {NUMBER.format(ERROR_GROUP_LIMIT)} найсвіжіших груп. Звузьте період або виберіть джерело.</p>
      )}
      {result.state === "ready" && result.data.groups.length > 0 && (
        <ul className="adm-list">
          {result.data.groups.map((group) => (
            <li key={group.fingerprint}>
              <Link href={errorJournalHref(filters, group.fingerprint)} className="adm-item" prefetch={false}>
                <div className="adm-item-head">
                  <span className="adm-item-title">{group.event}</span>
                  <span className="deal-chip" data-tone={group.level === "error" ? "late" : "todo"}>
                    {errorFilterLabel("level", group.level)}
                  </span>
                </div>
                {group.message && <p className="adm-item-meta wrap-anywhere">{group.message}</p>}
                <p className="adm-item-meta">
                  {errorFilterLabel("source", group.source)} · {errorFilterLabel("status", group.status)}
                </p>
                <p className="adm-item-meta">
                  Випадків за період {NUMBER.format(group.occurrences)} · <ErrorTime timestamp={group.lastSeen} />
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
};

export default AdminErrorsPage;
