"use client";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import type { AdminPlacementPerson } from "@/lib/server/admin-placement-repo";
import { PlacementActions } from "./placement-actions";
import { PlacementGrantFields } from "./placement-grant-fields";
import { PlacementGrantHistory } from "./placement-grant-history";
import { usePlacementSearch } from "./use-placement-search";

const WHEN = new Intl.DateTimeFormat("uk-UA", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Kyiv" });
const UAH = new Intl.NumberFormat("uk-UA");

const PlacementRow = ({ person, onChanged }: { person: AdminPlacementPerson; onChanged: () => void }) => (
  <li className="adm-item min-w-0">
    <div className="adm-item-head flex-wrap">
      <span className="adm-item-title wrap-anywhere">{person.name}</span>
      <span className="deal-chip" data-tone={person.published && person.tier >= 2 && !person.removal ? "done" : "todo"}>
        {person.removal ? "Знято з карти" : person.published ? "Опубліковано" : "Не опубліковано"}
      </span>
    </div>
    <p className="adm-item-meta wrap-anywhere">{person.email} · {person.id}</p>
    <p className="adm-item-meta">Рівень {person.tier}{person.grantTier ? ` · ручний мінімум ${person.grantTier}` : ""}</p>
    <p className="adm-item-meta">
      Чинні зарахування Monobank {UAH.format(person.bank)} ₴ · ручні коригування {UAH.format(person.adjustments)} ₴
      {person.otherCredits !== 0 && ` · інші проводки ${UAH.format(person.otherCredits)} ₴`}
      {" · "}залишок для рівня {UAH.format(Math.max(0, person.total))} ₴
      {person.total < 0 && ` · розбіжність у проводках ${UAH.format(person.total)} ₴`}
    </p>
    {person.removal && (
      <p className="adm-item-meta wrap-anywhere">
        Знято {WHEN.format(person.removal.at)} ({person.removal.adminEmail}) · коригування {UAH.format(person.removal.refunded)} ₴ · {person.removal.reason}
      </p>
    )}
    {person.eligible
      ? <PlacementGrantFields key={person.grantId ?? 0} person={person} onSaved={onChanged} />
      : <p className="adm-muted">Ручне розміщення недоступне для цього акаунта.</p>}
    {person.grantId !== null && <PlacementGrantHistory key={person.grantId} userId={person.id} />}
    {(person.removal || person.published || person.total > 0) && (
      <PlacementActions userId={person.id} removed={person.removal !== null} total={Math.max(0, person.total)} onChanged={onChanged} />
    )}
  </li>
);

export const PlacementPeople = ({ initial }: { initial: AdminPlacementPerson[] }) => {
  const { query, setQuery, result, busy, error, search, onChanged, clear } = usePlacementSearch();
  const people = result?.people ?? initial;
  return (
    <>
      <form className="mb-4 grid gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (!busy && query.trim().length >= 2) void search(query);
      }}>
        <Field label="Пошук акаунта" hint="Ім’я, повна електронна адреса або ID акаунта." htmlFor="placement-account-search">
          <Input id="placement-account-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} maxLength={254} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" className="w-auto px-4" disabled={busy || query.trim().length < 2}>{busy ? "Шукаємо…" : "Знайти"}</Button>
          {result && <Button variant="quiet" type="button" className="w-auto px-4" disabled={busy} onClick={clear}>До списку</Button>}
        </div>
      </form>
      {error && <p role="alert" className="auth-error">{error}</p>}
      {result?.truncated && <p role="status" className="adm-muted">Показано 25 акаунтів. Уточніть пошук.</p>}
      {people.length === 0 ? <p className="adm-empty">{result ? "Акаунтів не знайдено." : "Розміщень поки немає."}</p> : (
        <ul className="adm-list">{people.map((person) => <PlacementRow key={person.id} person={person} onChanged={onChanged} />)}</ul>
      )}
    </>
  );
};
