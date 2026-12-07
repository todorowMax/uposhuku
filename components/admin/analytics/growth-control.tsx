import Link from "next/link";
import { DRAFT_STEPS } from "@/lib/server/growth-control";
import type { DraftControlResult, DraftReason, GrowthQueue } from "@/lib/server/growth-control";

export namespace GrowthControlTypes {
  export type Props = { drafts: DraftControlResult; queue: GrowthQueue | null };
}

const LABELS = ["Завантажено", "Застосовано", "Спроба публікації", "Потрібен вхід", "Помилка входу", "Запит до API", "Зупинки API"];
const REASON_LABELS: Record<DraftReason, string> = {
  email_send: "Не вдалося надіслати код", email_code: "Не вдалося підтвердити код",
  phone_required: "Потрібен телефон", fee_overdue: "Є прострочена комісія", publish_error: "Помилка публікації",
};
const NUMBER = new Intl.NumberFormat("uk-UA");

export const GrowthControl = ({ drafts, queue }: GrowthControlTypes.Props) => (
  <>
    <section className="adm-card">
      <h2 className="adm-h2">Етапи підготовлених посилань</h2>
      <p className="adm-muted">Етапи браузера враховують лише сесії з явною згодою на статистику. Публікації рахуються окремо за підтвердженими джерелами в межах обраного періоду.</p>
      {drafts.state === "unavailable" && <p className="adm-muted">База телеметрії недоступна в цьому середовищі.</p>}
      {drafts.state === "failed" && <p className="adm-muted">Не вдалося завантажити дані контролю. Спробуйте оновити сторінку.</p>}
      {drafts.state === "ready" && drafts.rows.length === 0 && <p className="adm-muted">За цей період даних немає.</p>}
      {drafts.state === "ready" && drafts.rows.length > 0 && <ul className="grid gap-3">
        {drafts.rows.map((row) => <li key={row.sourceId} className="grid gap-1 border-b border-line pb-2 last:border-b-0">
          <p className="wrap-anywhere"><code>{row.sourceId}</code></p>
          {DRAFT_STEPS.map((step, index) => <p key={step}>{LABELS[index]} · {NUMBER.format(row.steps[step] ?? 0)}</p>)}
          {Object.entries(row.reasons).map(([reason, count]) => <p key={reason}>{REASON_LABELS[reason as DraftReason]} · {NUMBER.format(count)}</p>)}
          <p>Підтверджені публікації · {NUMBER.format(row.publications)}</p>
          {!!row.steps.draft_link_loaded && row.publications === 0 && <p>Завантажено; підтверджених публікацій за період немає.</p>}
        </li>)}
      </ul>}
    </section>
    <section className="adm-card">
      <h2 className="adm-h2">Контроль запитів через 48 годин</h2>
      {!queue && <p className="adm-muted">Не вдалося завантажити чергу запитів.</p>}
      {queue && <>
        <p className="adm-muted">Відкриті й не приховані запити, створені за обраний період і не менше 48 годин тому. Категорії можуть перетинатися.</p>
        <p>Усього · {NUMBER.format(queue.total)}; без відгуків зараз · {NUMBER.format(queue.noResponses)}; перший відгук після 48 годин · {NUMBER.format(queue.lateResponses)}; є відгуки без виділеного чи обраного · {NUMBER.format(queue.noSelection)}.</p>
        <p className="adm-muted">Відгуки без вибору потребують ручної перевірки; це не оцінка їхньої якості. Показано до 50 запитів. <Link href="/admin/requests">Відкрити Запити</Link></p>
        {queue.rows.length === 0 ? <p className="adm-muted">Запитів для перевірки немає.</p> : <ul className="grid gap-3">
          {queue.rows.map((row) => <li key={row.id} className="grid gap-1 border-b border-line pb-2 last:border-b-0">
            <p className="wrap-anywhere"><Link href={`/admin/requests?q=${encodeURIComponent(row.id)}`} prefetch={false} className="rounded-sm underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ink"><code>{row.id}</code></Link> · {row.tags || "Без тегів"}</p>
            {row.noResponses && <p>Зараз без відгуків</p>}
            {row.lateResponses && <p>За перші 48 годин без відгуків; пізніше відгуки з’явилися</p>}
            {row.noSelection && <p>Є відгуки, але нікого не виділено і не обрано</p>}
          </li>)}
        </ul>}
      </>}
    </section>
  </>
);
