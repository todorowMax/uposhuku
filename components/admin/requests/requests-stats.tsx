import { StatCard } from "@/components/admin/stat-card";
import { REQUEST_STATE_LABEL, type AdminRequestsTypes } from "@/lib/admin/requests";

export namespace RequestsStatsTypes {
  export type Props = { stats: AdminRequestsTypes.Stats };
}

const W = 640;
const H = 120;
const PAD = 4;
const shortDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;

export const RequestsStats = ({ stats }: RequestsStatsTypes.Props) => {
  const max = Math.max(1, ...stats.daily.map((point) => point.total));
  const slot = (W - PAD * 2) / stats.daily.length;
  const bar = Math.min(24, slot * 0.6);
  const states = Object.keys(REQUEST_STATE_LABEL) as AdminRequestsTypes.State[];
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Усього запитів" value={stats.total} />
        <StatCard label="Нових за 7 днів" value={stats.last7} note={`за 30 днів: ${stats.last30}`} />
        <StatCard label="Відкриті зараз" value={stats.byState.open} />
        <StatCard label="Відгуків на запити" value={stats.responses} />
        <StatCard label="Приховані" value={stats.byState.hidden} />
      </div>
      <section className="adm-card mt-3">
        <h2 className="adm-h2">Нові запити за 14 днів</h2>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Нові запити за останні 14 днів" className="h-auto w-full">
          <line x1={PAD} x2={W - PAD} y1={H - 18} y2={H - 18} className="stroke-line" />
          {stats.daily.map((point, index) => {
            const height = (point.total / max) * (H - 36);
            const x = PAD + slot * index + slot / 2;
            return (
              <g key={point.day}>
                <title>{`${shortDay(point.day)}: ${point.total}`}</title>
                <rect x={x - bar / 2} y={H - 18 - height} width={bar} height={height} rx={2} className="fill-brand" />
                {index % 2 === 0 && <text x={x} y={H - 4} textAnchor="middle" className="fill-ink-muted text-xs">{shortDay(point.day)}</text>}
              </g>
            );
          })}
        </svg>
        <p className="adm-muted">
          {states.map((state) => `${REQUEST_STATE_LABEL[state]}: ${stats.byState[state]}`).join(" · ")}
        </p>
      </section>
    </>
  );
};
