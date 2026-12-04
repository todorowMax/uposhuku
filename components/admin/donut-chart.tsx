// Кільцева діаграма на SVG без бібліотеки: частки за станами, підсумок у центрі, легенда зі словами й числами (колір не єдина ознака).

export namespace DonutChartTypes {
  export type Slice = { label: string; value: number; className: string };
  export type Props = { label: string; slices: Slice[] };
}

const R = 40;
const CIRCUMFERENCE = 2 * Math.PI * R;

export const DonutChart = ({ label, slices }: DonutChartTypes.Props) => {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  const arcs = slices.reduce<{ slice: DonutChartTypes.Slice; length: number; offset: number }[]>((acc, slice) => {
    const length = total ? (slice.value / total) * CIRCUMFERENCE : 0;
    const offset = acc.length ? acc[acc.length - 1].offset + acc[acc.length - 1].length : 0;
    return [...acc, { slice, length, offset }];
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg viewBox="0 0 100 100" role="img" aria-label={`${label}: ${total}`} className="size-32 shrink-0">
        <circle cx="50" cy="50" r={R} fill="none" strokeWidth="12" className="stroke-line" />
        <g transform="rotate(-90 50 50)">
          {arcs.filter((arc) => arc.length > 0).map(({ slice, length, offset }) => (
            <circle key={slice.label} cx="50" cy="50" r={R} fill="none" strokeWidth="12" strokeDasharray={`${length} ${CIRCUMFERENCE - length}`} strokeDashoffset={-offset} className={slice.className}>
              <title>{`${slice.label}: ${slice.value}`}</title>
            </circle>
          ))}
        </g>
        <text x="50" y="55" textAnchor="middle" className="fill-ink text-2xl font-bold">{total}</text>
      </svg>
      <ul className="grid gap-1 text-sm">
        {slices.map((slice) => (
          <li key={slice.label} className="flex items-center gap-2">
            <span aria-hidden className={`size-2.5 rounded-full ${slice.className.replace("stroke-", "bg-")}`} />
            <span>{slice.label}</span>
            <span className="ms-auto ps-3 font-semibold tabular-nums">{slice.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
