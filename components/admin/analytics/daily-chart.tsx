// Графік за днями без бібліотек: два стовпчики на день (перегляди й відвідувачі) у SVG на сервері.
// Тим, хто не бачить графіка, доступна таблиця під ним.

import type { DayPoint } from "@/lib/telemetry/analytics-report";

export namespace DailyChartTypes {
  export type Props = { points: DayPoint[] };
}

const W = 640;
const H = 180;
const PAD = { top: 8, right: 4, bottom: 22, left: 4 };

const shortDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

export const DailyChart = ({ points }: DailyChartTypes.Props) => {
  const max = Math.max(1, ...points.map((point) => point.views));
  const plotH = H - PAD.top - PAD.bottom;
  const slot = (W - PAD.left - PAD.right) / points.length;
  const bar = Math.max(2, Math.min(18, slot * 0.36));
  const y = (value: number) => PAD.top + plotH - (value / max) * plotH;
  const labelEvery = points.length > 14 ? 5 : 1;

  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Перегляди й відвідувачі за ${points.length} днів`} className="h-auto w-full">
        <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} className="stroke-line" />
        {points.map((point, index) => {
          const x = PAD.left + slot * index + slot / 2;
          return (
            <g key={point.day}>
              <title>{`${shortDay(point.day)}: перегляди ${point.views}, відвідувачі ${point.visitors}`}</title>
              <rect x={x - bar - 1} y={y(point.views)} width={bar} height={y(0) - y(point.views)} rx={2} className="fill-ink-muted/40" />
              <rect x={x + 1} y={y(point.visitors)} width={bar} height={y(0) - y(point.visitors)} rx={2} className="fill-brand" />
              {index % labelEvery === 0 && (
                <text x={x} y={H - 6} textAnchor="middle" className="fill-ink-muted text-xs">
                  {shortDay(point.day)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <p className="adm-muted flex flex-wrap gap-x-4">
        <span><span aria-hidden className="me-1 inline-block size-2.5 rounded-sm bg-ink-muted/40" />Перегляди (макс. {max})</span>
        <span><span aria-hidden className="me-1 inline-block size-2.5 rounded-sm bg-brand" />Відвідувачі</span>
      </p>
      <details className="mt-2">
        <summary className="cursor-pointer text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ink">Таблиця за днями</summary>
        <table className="mt-2 w-full border-collapse text-start text-sm">
          <caption className="sr-only">Перегляди, відвідувачі й інші події за днями</caption>
          <thead className="border-b border-line text-ink-muted">
            <tr>
              <th scope="col" className="py-1.5 pe-2 text-start font-semibold">День</th>
              <th scope="col" className="py-1.5 pe-2 text-end font-semibold">Перегляди</th>
              <th scope="col" className="py-1.5 pe-2 text-end font-semibold">Відвідувачі</th>
              <th scope="col" className="py-1.5 text-end font-semibold">Інші події</th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((point) => (
              <tr key={point.day} className="border-b border-line last:border-b-0">
                <th scope="row" className="py-1.5 pe-2 text-start font-normal">{shortDay(point.day)}</th>
                <td className="py-1.5 pe-2 text-end tabular-nums">{point.views}</td>
                <td className="py-1.5 pe-2 text-end tabular-nums">{point.visitors}</td>
                <td className="py-1.5 text-end tabular-nums">{point.actions}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
};
