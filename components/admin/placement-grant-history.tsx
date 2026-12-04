"use client";

import { Button } from "@/components/ui/button";
import { usePlacementGrantHistory } from "./use-placement-grant-history";
const WHEN = new Intl.DateTimeFormat("uk-UA", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Kyiv" });

export const PlacementGrantHistory = ({ userId }: { userId: string }) => {
  const { history, busy, error, load } = usePlacementGrantHistory(userId);

  return (
    <div className="mt-2">
      {history && (
        <ul className="grid gap-1">
          {history.rows.map((row) => (
            <li key={row.id} className="adm-item-meta wrap-anywhere">
              <strong>{row.tier === null ? "Рівень відкликано" : `Призначено рівень ${row.tier}`}</strong>
              {" · "}{WHEN.format(row.createdAt)}{" · "}{row.actorUserId}<br />{row.reason}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="auth-error">Не вдалося завантажити журнал.</p>}
      {(!history || history.next) && (
        <Button variant="link" className="px-0" disabled={busy} onClick={() => void load(history?.next ?? null)}>
          {busy ? "Завантажуємо…" : history ? "Раніші записи" : "Журнал ручного розміщення"}
        </Button>
      )}
    </div>
  );
};
