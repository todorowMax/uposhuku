import { DailyChart } from "@/components/admin/analytics/daily-chart";
import { StatTable } from "@/components/admin/analytics/stat-table";
import { SOCIAL_ACTIONS } from "@/lib/telemetry/analytics-report";
import type { AnalyticsReport, FunnelStep } from "@/lib/telemetry/analytics-report";
import { eventLabel } from "@/lib/telemetry/analytics-labels";
import { CHANNEL_LABELS } from "@/lib/telemetry/traffic-source";

export namespace AnalyticsReportViewTypes {
  export type Props = { report: AnalyticsReport };
}

const NUMBER = new Intl.NumberFormat("uk-UA");

const funnelRows = (steps: FunnelStep[]) => {
  const first = steps[0]?.people ?? 0;
  return steps.map((step) => ({
    key: step.event,
    label: eventLabel(step.event),
    values: [step.people, first > 0 ? `${Math.round((step.people / first) * 100)}%` : "—"],
  }));
};

export const AnalyticsReportView = ({ report }: AnalyticsReportViewTypes.Props) => (
  <>
    <section className="adm-card">
      <h2 className="adm-h2">За {report.days} днів</h2>
      <dl>
        <dt>Перегляди сторінок</dt><dd>{NUMBER.format(report.totals.views)}</dd>
        <dt>Відвідувачі</dt><dd>{NUMBER.format(report.totals.visitors)}</dd>
        <dt>Сесії</dt><dd>{NUMBER.format(report.totals.sessions)}</dd>
        <dt>Усі події, крім переглядів</dt><dd>{NUMBER.format(report.totals.actions)}</dd>
      </dl>
      <p className="adm-muted">Без згоди на статистику відвідувач = сесія, тому повторні візити можуть рахуватися двічі. Свої сесії (?internal=1) і боти не враховані.</p>
    </section>

    <section className="adm-card">
      <h2 className="adm-h2">По днях (за Києвом)</h2>
      <DailyChart points={report.daily} />
    </section>

    <section className="adm-card">
      <h2 className="adm-h2">Соцмережі та інші канали</h2>
      <StatTable
        caption="Канали: сесії, відвідувачі і дії"
        head={["Канал", "Сесії", "Люди", "Дії"]}
        empty="Поки немає сесій із соцмереж. Додайте до посилань ?utm_source=threads або ?utm_source=reddit."
        rows={report.social.map((row) => ({
          key: row.channel,
          label: CHANNEL_LABELS[row.channel],
          values: [row.sessions, row.visitors, SOCIAL_ACTIONS.reduce((sum, name) => sum + (row.actions[name] ?? 0), 0)],
        }))}
      />
      <p className="adm-muted">Для кожної дії рахуємо сесії, у яких перейшли в поле запиту, натиснули «Опублікувати», почали вхід, відкрили чат чи натиснули «Я виконавець».</p>
    </section>

    <section className="adm-card">
      <h2 className="adm-h2">Джерела</h2>
      <StatTable caption="Джерела трафіку" head={["Джерело", "Сесії", "Люди"]} rows={report.sources.map((row) => ({ key: `${row.channel}:${row.label}`, label: `${CHANNEL_LABELS[row.channel]}${row.label === "—" ? "" : ` · ${row.label}`}`, values: [row.sessions, row.visitors] }))} />
    </section>

    <section className="adm-card">
      <h2 className="adm-h2">Рефереры</h2>
      <StatTable caption="Сайти, з яких прийшли" head={["Сайт", "Сесії"]} rows={report.referrers.map((row) => ({ key: row.label, label: row.label, values: [row.sessions] }))} />
    </section>

    <section className="adm-card">
      <h2 className="adm-h2">UTM-мітки</h2>
      <StatTable caption="Значення utm_source" head={["utm_source", "Сесії"]} rows={report.utm.map((row) => ({ key: row.label, label: row.label, values: [row.sessions] }))} empty="Міток поки не було." />
    </section>

    <section className="adm-card">
      <h2 className="adm-h2">Топ сторінок</h2>
      <StatTable caption="Найпопулярніші сторінки" head={["Сторінка", "Перегл.", "Люди"]} rows={report.pages.map((row) => ({ key: row.path, label: row.path, values: [row.views, row.visitors] }))} />
    </section>

    <section className="adm-card">
      <h2 className="adm-h2">Країни та пристрої</h2>
      <StatTable caption="Країни" head={["Країна", "Сесії"]} rows={report.countries.map((row) => ({ key: row.label, label: row.label, values: [row.sessions] }))} />
      <StatTable caption="Пристрої" head={["Пристрій", "Сесії"]} rows={report.devices.map((row) => ({ key: row.label, label: row.label, values: [row.sessions] }))} />
    </section>

    <section className="adm-card">
      <h2 className="adm-h2">Події</h2>
      <StatTable caption="Події за період" head={["Подія", "Разів", "Люди"]} rows={report.events.map((row) => ({ key: row.name, label: eventLabel(row.name), values: [row.events, row.people] }))} empty="Подій поки немає." />
    </section>

    <section className="adm-card">
      <h2 className="adm-h2">Воронка замовника</h2>
      <StatTable caption="Воронка замовника" head={["Крок", "Люди", "Від 1-го"]} rows={funnelRows(report.customerFunnel)} />
    </section>

    <section className="adm-card">
      <h2 className="adm-h2">Воронка виконавця</h2>
      <StatTable caption="Воронка виконавця" head={["Крок", "Люди", "Від 1-го"]} rows={funnelRows(report.performerFunnel)} />
      <p className="adm-muted">Воронки рахують охоплення (скільки людей хоч раз дійшли до кроку), а не сувору послідовність.</p>
    </section>
  </>
);

