"use client";

import { useState } from "react";
import { DonutChart } from "@/components/admin/donut-chart";
import { PeriodPills } from "@/components/admin/period-pills";
import { StatCard } from "@/components/admin/stat-card";
import type { PeriodPillsTypes } from "@/components/admin/period-pills";
import { REQUEST_STATE_LABEL, type AdminRequestsTypes } from "@/lib/admin/requests";

export namespace RequestsStatsTypes {
  export type Props = { stats: AdminRequestsTypes.Stats };
  export type Period = "7" | "30" | "all";
}

const W = 640;
const H = 120;
const PAD = 4;
const PERIODS: PeriodPillsTypes.Option<RequestsStatsTypes.Period>[] = [
  { value: "7", label: "7 днів" },
  { value: "30", label: "30 днів" },
  { value: "all", label: "Усе" },
];
const SLICE_CLASS: Record<AdminRequestsTypes.State, string> = { open: "stroke-online", closed: "stroke-ink-muted", expired: "stroke-brand", hidden: "stroke-danger" };
const shortDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

export const RequestsStats = ({ stats }: RequestsStatsTypes.Props) => {
  const [period, setPeriod] = useState<RequestsStatsTypes.Period>("7");
  const days = period === "7" ? 7 : 30;
  const daily = stats.daily.slice(-days);
  const created = period === "7" ? stats.last7 : period === "30" ? stats.last30 : stats.total;
  const max = Math.max(1, ...daily.map((point) => point.total));
  const slot = (W - PAD * 2) / daily.length;
  const bar = Math.min(24, slot * 0.6);
  const labelEvery = daily.length > 14 ? 5 : 1;
  const states = Object.keys(REQUEST_STATE_LABEL) as AdminRequestsTypes.State[];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="adm-h2 m-0">Огляд</h2>
        <PeriodPills label="Період" options={PERIODS} value={period} onChange={setPeriod} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label={period === "all" ? "Усього запитів" : "Нових за період"} value={created} note={`усього: ${stats.total}`} />
        <StatCard label="Відкриті зараз" value={stats.byState.open} />
        <StatCard label="Закриті" value={stats.byState.closed + stats.byState.expired} note={`із них за строком: ${stats.byState.expired}`} />
        <StatCard label="Приховані" value={stats.byState.hidden} />
        <StatCard label="Відгуків на запити" value={stats.responses} />
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <section className="adm-card lg:col-span-2">
          <h2 className="adm-h2">Нові запити за {days} днів</h2>
          <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Нові запити за останні ${days} днів`} className="h-auto w-full">
            <line x1={PAD} x2={W - PAD} y1={H - 18} y2={H - 18} className="stroke-line" />
            {daily.map((point, index) => {
              const height = (point.total / max) * (H - 36);
              const x = PAD + slot * index + slot / 2;
              return (
                <g key={point.day}>
                  <title>{`${shortDay(point.day)}: ${point.total}`}</title>
                  <rect x={x - bar / 2} y={H - 18 - height} width={bar} height={height} rx={2} className="fill-brand" />
                  {index % labelEvery === 0 && <text x={x} y={H - 4} textAnchor="middle" className="fill-ink-muted text-xs">{shortDay(point.day)}</text>}
                </g>
              );
            })}
          </svg>
          {period === "all" && <p className="adm-muted">Діаграма показує останні 30 днів.</p>}
        </section>
        <section className="adm-card">
          <h2 className="adm-h2">За станами</h2>
          <DonutChart label="Запитів усього" slices={states.map((state) => ({ label: REQUEST_STATE_LABEL[state], value: stats.byState[state], className: SLICE_CLASS[state] }))} />
        </section>
      </div>
    </>
  );
};
