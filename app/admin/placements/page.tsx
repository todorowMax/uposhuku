// /admin/placements: люди, які платили за розміщення на карті, і ті, кому публікацію заборонено. «Зняти з карти» прибирає
// профіль з карти, обнуляє оплачений рівень записом «повернення» й забороняє публікацію; «Дозволити повернення на карту» знімає заборону.
// Гроші в банку повертає власник вручну: сторінка лише веде облік.

import { notFound } from "next/navigation";
import { PlacementActions } from "@/components/admin/placement-actions";
import { getAdmin } from "@/lib/server/admin";
import { listPlacementPeople } from "@/lib/server/map-removal-repo";

const WHEN = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Kyiv" });
const UAH = new Intl.NumberFormat("uk-UA");

export default async function AdminPlacementsPage() {
  if (!(await getAdmin())) notFound();
  const people = await listPlacementPeople();
  return (
    <>
      <h1 className="adm-title">Розміщення на карті</h1>
      <p className="adm-muted">Повернення грошей у банку ви робите вручну, поза застосунком: тут лише запис і зняття з карти.</p>
      {people.length === 0 ? (
        <p className="adm-empty">Платників і знятих поки немає.</p>
      ) : (
        <ul className="adm-list">
          {people.map((person) => (
            <li key={person.userId} className="adm-item">
              <div className="adm-item-head">
                <span className="adm-item-title">{person.name}</span>
                <span className="deal-chip" data-tone={person.removal ? "todo" : person.published ? "done" : "todo"}>
                  {person.removal ? "Знято з карти" : person.published ? "На карті" : "Не опубліковано"}
                </span>
              </div>
              <p className="adm-item-meta">
                {person.email} · опубліковано: {person.published ? "так" : "ні"} · сплачено {UAH.format(person.total)} ₴ · рівень {person.level}
              </p>
              {person.removal && (
                <p className="adm-item-meta">
                  Знято {WHEN.format(person.removal.at)} ({person.removal.adminEmail}), повернення {UAH.format(person.removal.refunded)} ₴. Причина: {person.removal.reason}
                </p>
              )}
              <PlacementActions userId={person.userId} removed={person.removal !== null} total={person.total} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
