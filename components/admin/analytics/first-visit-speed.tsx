import { SPEED_SIGNALS, type FirstVisitSpeedTypes } from "@/lib/telemetry/first-visit-speed";
import { analyticsPeriodLabel, analyticsShare } from "./analytics-format";
import { StatTable } from "./stat-table";

export namespace FirstVisitSpeedViewTypes {
  export type Props = {
    since: number;
    until: number;
    groups: FirstVisitSpeedTypes.Group[];
  };
}

const SIGNAL_LABELS: Record<FirstVisitSpeedTypes.Signal, string> = {
  composer_ready: "Поле готове до вводу",
  performers_ready: "Дані виконавців готові",
  map_ready: "Карту показано",
  LCP: "LCP",
  INP: "INP",
  CLS: "CLS",
  explicit_search: "Від натискання пошуку до результату",
};
const DEVICE = { mobile: "Телефон", desktop: "Комп’ютер", tablet: "Планшет", unknown: "Пристрій невідомий" };
const ENTRY = { navigation: "Завантаження", route: "Перехід на головну" };
const NUMBER = new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 4 });
const formatValue = (value: number | null) => value === null ? "…" : NUMBER.format(value);
const groupTitle = ({ kind, release, device, visits }: FirstVisitSpeedTypes.Group) =>
  `${DEVICE[device]} · ${ENTRY[kind]} · ${release ?? "Версія невідома"} · n = ${NUMBER.format(visits)}`;

const speedRows = (group: FirstVisitSpeedTypes.Group) =>
  SPEED_SIGNALS.filter((signal) => group.kind === "navigation" || signal !== "LCP" && signal !== "INP" && signal !== "CLS")
    .map((signal) => {
      const { n, p50, p75, p90, missing, eligible } = group.signals[signal];
      return {
        key: signal,
        label: SIGNAL_LABELS[signal],
        values: [n, [p50, p75, p90].map(formatValue).join(" / "), analyticsShare(missing, eligible)],
      };
    });

export const FirstVisitSpeedView = ({ since, until, groups }: FirstVisitSpeedViewTypes.Props) => (
  <section className="adm-card">
    <h2 className="adm-h2">Швидкість і доступність головної</h2>
    <p className="adm-muted">{analyticsPeriodLabel(since, until)}</p>
    {groups.length === 0 ? <p className="adm-muted">Недостатньо даних</p> : (
      <>
        <p className="adm-muted">
          Перший записаний перегляд головної в сесії для кожного типу входу.
          Час у мс. CLS без одиниць. Сигнал може загубитися навіть тоді, коли сторінка працює.
        </p>
        <div className="grid gap-3">
          {groups.map((group) => {
            const title = groupTitle(group);
            const { webgl2, initialization, timeout } = group.fallbacks;
            return (
              <div key={JSON.stringify([group.device, group.kind, group.release])}>
                <h3 className="font-semibold">{title}</h3>
                <StatTable caption={title} head={["Сигнал", "n", "p50 / p75 / p90", "Без сигналу"]} rows={speedRows(group)} />
                <p className="adm-muted">
                  Без WebGL2 {NUMBER.format(webgl2)} · Збій запуску {NUMBER.format(initialization)} ·
                  Довге очікування карти {NUMBER.format(timeout)} · Карта з’явилася після очікування {NUMBER.format(group.lateMap)}
                </p>
              </div>
            );
          })}
        </div>
      </>
    )}
  </section>
);
