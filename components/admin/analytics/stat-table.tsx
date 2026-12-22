// Проста таблиця звіту: підпис і до трьох чисел. Лише для читання, без стану.

export namespace StatTableTypes {
  export type Row = { key: string; label: string; values: (number | string)[] };
  export type Props = { caption: string; head: string[]; rows: Row[]; empty?: string };
}

const NUMBER = new Intl.NumberFormat("uk-UA");

export const StatTable = ({ caption, head, rows, empty = "Поки немає даних." }: StatTableTypes.Props) => {
  if (rows.length === 0) return <p className="adm-muted">{empty}</p>;
  return (
    <table className="w-full table-fixed border-collapse text-start text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead className="border-b border-line text-ink-muted">
        <tr>
          <th scope="col" className="py-1.5 pe-2 text-start font-semibold">{head[0]}</th>
          {head.slice(1).map((title) => (
            <th key={title} scope="col" className="w-18 py-1.5 ps-1 text-end font-semibold sm:w-24">{title}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} className="border-b border-line last:border-b-0">
            <th scope="row" className="py-1.5 pe-2 text-start font-normal wrap-anywhere">{row.label}</th>
            {row.values.map((value, index) => (
              <td key={index} className="py-1.5 ps-1 text-end tabular-nums wrap-anywhere">{typeof value === "number" ? NUMBER.format(value) : value}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
};
