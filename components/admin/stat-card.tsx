// Картка-показник адмінки: число, підпис і необов'язкова примітка. Для рядів метрик у розділах статистики.

export namespace StatCardTypes {
  export type Props = { label: string; value: string | number; note?: string };
}

const NUMBER = new Intl.NumberFormat("uk-UA");

export const StatCard = ({ label, value, note }: StatCardTypes.Props) => (
  <div className="adm-card">
    <p className="adm-muted">{label}</p>
    <p className="mt-1 text-2xl font-bold tabular-nums">{typeof value === "number" ? NUMBER.format(value) : value}</p>
    {note && <p className="adm-muted mt-1">{note}</p>}
  </div>
);
