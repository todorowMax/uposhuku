import { formatMoney } from "@/lib/admin/format";
import type { getAdminUserMetrics } from "@/lib/server/admin-users";

export namespace AdminUserMetricsTypes {
  export type Props = { metrics: Awaited<ReturnType<typeof getAdminUserMetrics>> };
}

const amount = new Intl.NumberFormat("uk-UA");

export const AdminUserMetrics = ({ metrics }: AdminUserMetricsTypes.Props) => (
  <>
    <section className="adm-card">
      <h2 className="adm-h2">Активність за весь час</h2>
      <dl>
        <dt>Створені запити</dt><dd>{amount.format(metrics.requests)}</dd>
        <dt>Надіслані відгуки на запити</dt><dd>{amount.format(metrics.responses)}</dd>
        <dt>Угоди в обох ролях</dt><dd>{amount.format(metrics.deals.total)}</dd>
        <dt>Завершені угоди в обох ролях</dt><dd>{amount.format(metrics.deals.completed)}</dd>
        <dt>Отримані відгуки про роботу</dt><dd>{amount.format(metrics.performer.reviews)}</dd>
        <dt>Середня оцінка виконавця</dt><dd>{metrics.performer.rating === null ? "Ще немає" : amount.format(metrics.performer.rating)}</dd>
      </dl>
    </section>
    <section className="adm-card">
      <h2 className="adm-h2">Оплати за весь час</h2>
      <dl>
        <dt>Зараховані оплати за розміщення</dt><dd>{amount.format(metrics.placements.total)} · {formatMoney(metrics.placements.uah)}</dd>
        <dt>Сплачені рахунки за комісію</dt><dd>{amount.format(metrics.fees.total)} · {formatMoney(metrics.fees.kop / 100)}</dd>
      </dl>
      <p className="adm-muted">Оплати за розміщення враховують зарахування Monobank. Ручні повернення окремо не віднімаються.</p>
    </section>
  </>
);
