import type { FirstVisitReportTypes } from "@/lib/telemetry/first-visit-report";
import type { FirstVisitActionTypes } from "@/lib/telemetry/first-visit-actions";
import { analyticsPeriodLabel, analyticsShare } from "./analytics-format";
import { StatTable } from "./stat-table";

export namespace FirstVisitActionsViewTypes {
  export type Props = { report: FirstVisitReportTypes.Report };
}

const ORIGIN = { input: "Введення тексту", filter: "Фільтр", explicit: "Кнопка або Enter" };
const NUMBER = new Intl.NumberFormat("uk-UA");

const actionRows = (a: FirstVisitActionTypes.Steps) => [
  { key: "entered", label: "Увійшли на головну або до чернетки", values: [a.entered, analyticsShare(a.entered, a.entered)] },
  { key: "input", label: "Ввели текст або змінили фільтр", values: [a.inputOrFilter, analyticsShare(a.inputOrFilter, a.entered)] },
  { key: "results", label: "Побачили кількість результатів", values: [a.results, analyticsShare(a.results, a.entered)] },
  { key: "opened", label: "Відкрили список або профіль", values: [a.opened, analyticsShare(a.opened, a.entered)] },
  { key: "list", label: "Відкрили список після пошуку", values: [a.listOpened, analyticsShare(a.listOpened, a.entered)] },
  { key: "profile", label: "Відкрили профіль після пошуку", values: [a.profileOpened, analyticsShare(a.profileOpened, a.entered)] },
  { key: "submit", label: "Натиснули «Опублікувати»", values: [a.submits, analyticsShare(a.submits, a.entered)] },
  { key: "success", label: "Отримали підтвердження після натискання", values: [a.confirmed, analyticsShare(a.confirmed, a.entered)] },
  { key: "performer", label: "Натиснули вхід для виконавця", values: [a.performerEntry, analyticsShare(a.performerEntry, a.entered)] },
  { key: "import", label: "Застосували підготовлену чернетку", values: [a.draftImported, analyticsShare(a.draftImported, a.entered)] },
];

const searchRows = (searches: FirstVisitActionTypes.Search[]) =>
  searches.map(({ origin, count, hasTags, sessions, opened }) => ({
    key: `${origin}:${count}:${hasTags}`,
    label: `${ORIGIN[origin]} · ${hasTags ? "з тегами" : "без тегів"} · ${count === "zero" ? "0" : "є збіги"}`,
    values: [sessions, opened, analyticsShare(opened, sessions)],
  }));

export const FirstVisitActionsView = ({ report }: FirstVisitActionsViewTypes.Props) => {
  const { actions, searches, since, until, profileSources } = report;
  return (
    <section className="adm-card">
      <h2 className="adm-h2">Дії після входу</h2>
      <p className="adm-muted">{analyticsPeriodLabel(since, until)}</p>
      <StatTable
        caption="Дії за сесіями"
        head={["Крок", "Сесії", "Від входів"]}
        rows={actions.entered ? actionRows(actions) : []}
        empty="Недостатньо даних"
      />
      {actions.profileOpened > 0 && (
        <p className="adm-muted">
          Профіль зі списку {NUMBER.format(profileSources.list)} · З карти {NUMBER.format(profileSources.map)} ·
          Інші переходи {NUMBER.format(profileSources.other)}
        </p>
      )}
      <p className="adm-muted">
        Кожен крок рахується раз на сесію. Пошук і публікація мають окремі послідовності.
        Для імпорту потрібна явна згода на статистику.
      </p>
      <h3 className="mt-3 font-semibold">Які результати відкривають</h3>
      <StatTable
        caption="Перехід зі знайдених результатів до списку або профілю"
        head={["Пошук", "Сесії", "Відкрили", "Частка"]}
        rows={searchRows(searches)}
        empty="Недостатньо даних"
      />
    </section>
  );
};
