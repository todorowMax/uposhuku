import type { DraftPublicationGroup } from "@/lib/server/request-draft-publications";

export namespace DraftPublicationsTypes {
  export type Props = { groups: DraftPublicationGroup[] | null; days: number };
}

const NUMBER = new Intl.NumberFormat("uk-UA");

export const DraftPublications = ({ groups, days }: DraftPublicationsTypes.Props) => (
  <section className="adm-card">
    <h2 className="adm-h2">Запити з підготовлених посилань</h2>
    {!groups && <p className="adm-muted">Не вдалося завантажити дані про публікації.</p>}
    {groups?.length === 0 && <p className="adm-muted">За {days} днів не було публікацій з підтвердженим джерелом.</p>}
    {groups && groups.length > 0 && (
      <>
        <p className="adm-muted">За {days} днів. До 50 посилань і 5 останніх ID запитів на кожне.</p>
        <ul className="grid gap-3">
          {groups.map(({ sourceId, replyRef, count, requestIds }) => (
            <li key={sourceId} className="grid gap-1 border-b border-line pb-2 last:border-b-0">
              <p className="wrap-anywhere"><code>{sourceId}</code>{replyRef && <> · Версія <code>{replyRef}</code></>}</p>
              <p>Публікацій · {NUMBER.format(count)}</p>
              <p className="adm-muted wrap-anywhere">ID запитів · {requestIds.join(", ")}</p>
            </li>
          ))}
        </ul>
      </>
    )}
  </section>
);
