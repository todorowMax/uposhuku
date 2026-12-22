import type { GrowthRequestResponsesTypes } from "@/lib/server/growth-request-responses";
import { analyticsPeriodLabel, analyticsShare } from "./analytics-format";
import { StatTable } from "./stat-table";

export namespace RequestResponseControlTypes {
  export type Props = { result: GrowthRequestResponsesTypes.Result };
}

const responseRows = ({ created, eligible, answeredWithinDay, recent, recentAnswered }: GrowthRequestResponsesTypes.Totals) => [
  { key: "created", label: "Створено запитів", values: [created, ""] },
  { key: "within", label: "Перший відгук за 24 години", values: [`${answeredWithinDay} / ${eligible}`, analyticsShare(answeredWithinDay, eligible)] },
  { key: "recent", label: "Відгуки на запити, яким менше 24 годин", values: [`${recentAnswered} / ${recent}`, analyticsShare(recentAnswered, recent)] },
];

export const RequestResponseControl = ({ result }: RequestResponseControlTypes.Props) => (
  <section className="adm-card">
    <h2 className="adm-h2">Запити і відгуки за перші 24 години</h2>
    <p className="adm-muted">{analyticsPeriodLabel(result.since, result.until)}</p>
    {result.state === "failed" ? <p className="adm-muted">Не вдалося завантажити запити й відгуки.</p> : (
      <>
        <p className="adm-muted">
          Враховано відкриті й закриті неприховані запити, крім демо та керованих акаунтів.
          Якщо виконавець відкликав відгук, його немає в підрахунку.
        </p>
        <StatTable caption="Відгуки за перші 24 години" head={["Показник", "Запити", "Частка"]} rows={responseRows(result.data)} />
      </>
    )}
  </section>
);
