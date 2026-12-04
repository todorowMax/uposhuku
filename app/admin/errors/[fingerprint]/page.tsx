import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdminPage } from "@/lib/server/admin-page";
import { getAdminUser } from "@/lib/server/admin-users";
import { errorFilterLabel, errorJournalHref, parseErrorFilters } from "@/lib/telemetry/error-filters";
import type { ErrorFiltersTypes } from "@/lib/telemetry/error-filters";
import { readErrorGroup } from "@/lib/telemetry/error-journal";
import { ErrorTime } from "../error-time";
import { JournalFeedback } from "../journal-feedback";

export const metadata: Metadata = { title: "Випадки помилки · Findlyfy" };

const NUMBER = new Intl.NumberFormat("uk-UA");

namespace ErrorGroupPageTypes {
  export type Props = {
    params: Promise<{ fingerprint: string }>;
    searchParams: Promise<ErrorFiltersTypes.Params>;
  };
}

const AdminErrorGroupPage = async ({ params, searchParams }: ErrorGroupPageTypes.Props) => {
  await requireAdminPage();
  const { fingerprint } = await params;
  if (!/^[a-f0-9]{16}$/.test(fingerprint)) notFound();
  const filters = parseErrorFilters(await searchParams);
  const result = await readErrorGroup(fingerprint, filters);

  const back = <Link href={errorJournalHref(filters)} className="adm-jump">До журналу помилок</Link>;
  if (result.state !== "ready") {
    return (
      <>
        {back}
        <h1 className="adm-title">Випадки помилки</h1>
        <JournalFeedback state={result.state} href={errorJournalHref(filters, fingerprint)} />
      </>
    );
  }
  if (!result.data) {
    return (
      <>
        {back}
        <h1 className="adm-title">Випадки помилки</h1>
        <p className="adm-empty">За цими фільтрами випадків більше немає.</p>
      </>
    );
  }

  const { group, samples } = result.data;
  const accounts = new Map(await Promise.all(samples.filter((sample) => sample.paymentUserId).map(async (sample) => {
    const id = sample.paymentUserId!;
    const user = await getAdminUser(id);
    return [id, user && !user.deletedAt ? user.email : null] as const;
  })));
  return (
    <>
      {back}
      <h1 className="adm-title">{group.event}</h1>
      <p className="adm-item-meta">
        {errorFilterLabel("level", group.level)} · {errorFilterLabel("source", group.source)} · {errorFilterLabel("status", group.status)}
      </p>
      <p className="adm-item-meta">Випадків за період {NUMBER.format(group.occurrences)}</p>

      <h2 className="adm-h2">Останні випадки</h2>
      <ol className="adm-list">
        {samples.map((sample) => (
          <li key={sample.id} className="adm-item min-w-0">
            <h3 className="adm-item-title"><ErrorTime timestamp={sample.createdAt} /></h3>
            {(sample.route || sample.release) && (
              <p className="adm-item-meta wrap-anywhere">
                {sample.route && <code>{sample.route}</code>}
                {sample.route && sample.release && " · "}
                {sample.release && <>Збірка <code>{sample.release}</code></>}
              </p>
            )}
            {sample.message && <p className="wrap-anywhere">{sample.message}</p>}
            {sample.paymentUserId && accounts.has(sample.paymentUserId) && accounts.get(sample.paymentUserId) && (
              <p className="adm-item-meta wrap-anywhere">Акаунт: <Link href={`/admin/users/${encodeURIComponent(sample.paymentUserId)}`} className="adm-jump">{accounts.get(sample.paymentUserId)}</Link></p>
            )}
            {sample.paymentOperationId && <p className="adm-item-meta wrap-anywhere">ID операції: <code>{sample.paymentOperationId}</code></p>}
            {sample.stack && (
              <details>
                <summary className="cursor-pointer">Стек викликів</summary>
                <pre className="adm-item-meta wrap-anywhere whitespace-pre-wrap">{sample.stack}</pre>
              </details>
            )}
          </li>
        ))}
      </ol>
    </>
  );
};

export default AdminErrorGroupPage;
