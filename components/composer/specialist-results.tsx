"use client";

import { useLayoutEffect, useRef, type MouseEvent } from "react";
import { GroupPlacementAmount } from "@/components/maplibre/group-placement-amount";
import { PerformerShortCard } from "@/components/maplibre/performer-short-card";
import { Button } from "@/components/ui/button";
import { CITIES } from "@/lib/map/cities";
import { loadRealPerformers, usePerformerSnapshot } from "@/lib/map/performers";
import { rememberSpecialistListScroll } from "@/lib/map/specialist-list";
import type { Performer } from "@/lib/map/types";
import { useSpecialistResults } from "@/lib/map/use-specialist-results";
import { tagLabel } from "@/lib/tags/engine";
import { matchingRequestTags } from "@/lib/tags/match";

export namespace SpecialistResultsTypes {
  export type Props = {
    restore: { id: string | null; top: number };
    onOpenProfile: (id: string, top: number) => void;
    onClose: () => void;
    onFilters: () => void;
  };
  export type CardProps = Pick<Props, "onClose" | "onOpenProfile"> & {
    person: Performer;
    wanted: readonly string[];
  };
}

const ResultCard = ({ person, wanted, onClose, onOpenProfile }: SpecialistResultsTypes.CardProps) => {
  const city = CITIES.find(({ id }) => id === person.cityId);
  const skills = matchingRequestTags(wanted, person.tags);
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpenProfile(person.id, event.currentTarget.closest(".ui-screen-body")?.scrollTop ?? 0);
  };
  return (
    <li className="min-w-0">
      <PerformerShortCard
        performer={person}
        cityName={city?.name}
        labelOf={tagLabel}
        className="specialist-result-card"
        headerAction={<GroupPlacementAmount performer={person} onClose={onClose} />}
        actions={
          <div className="col-span-full grid gap-2">
            {skills.length > 0 && <p className="text-xs text-ink-muted">Збіглися теги · {skills.map(tagLabel).join(", ")}</p>}
            {person.tier > 1 && <p className="text-xs font-medium text-ink-muted">Просування</p>}
            <a
              className="offer-secondary inline-flex items-center justify-center"
              href={`/p/${encodeURIComponent(person.id)}`}
              data-specialist-profile={person.id}
              aria-label={`Переглянути профіль: ${person.name}`}
              onClick={open}
            >
              Переглянути профіль
            </a>
          </div>
        }
      />
    </li>
  );
};

export const SpecialistResults = ({ restore, onOpenProfile, onClose, onFilters }: SpecialistResultsTypes.Props) => {
  const result = useSpecialistResults();
  const { status, hasResult } = usePerformerSnapshot();
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = root.current?.closest(".ui-screen-body");
    if (!panel) return;
    // Після власного автофокусу діалогу браузер уже може точно відновити прокрутку листа.
    const frame = requestAnimationFrame(() => {
      const target = Array.from(root.current?.querySelectorAll<HTMLAnchorElement>("[data-specialist-profile]") ?? [])
        .find((element) => element.dataset.specialistProfile === restore.id);
      target?.focus({ preventScroll: true });
      panel.scrollTop = restore.top;
    });
    const onScroll = () => rememberSpecialistListScroll(panel.scrollTop);
    panel.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      panel.removeEventListener("scroll", onScroll);
    };
  }, [restore]);

  const retry = status === "error" || status === "stale";
  return (
    <div ref={root} className="grid gap-3">
      {!hasResult && <p role="status">{status === "error" ? "Не вдалося завантажити спеціалістів" : "Шукаємо спеціалістів…"}</p>}
      {status === "stale" && <p role="status">Показуємо попередні результати.</p>}
      {retry && <Button variant="secondary" onClick={() => void loadRealPerformers()}>Спробувати ще раз</Button>}
      {result.unrecognized && <p>Не вдалося визначити послугу. Додайте тег.</p>}
      {hasResult && result.people.length === 0 && (
        <>
          <p role="status">{result.restricted ? "За цими умовами збігів немає" : "На карті поки немає спеціалістів"}</p>
          {result.restricted && <Button variant="secondary" onClick={onFilters}>Змінити фільтри</Button>}
          <Button variant="secondary" onClick={onClose}>Повернутися до опису</Button>
        </>
      )}
      {result.people.length > 0 && (
        <ul className="grid gap-3" aria-label="Знайдені спеціалісти">
          {result.people.map((person) => <ResultCard key={person.id} person={person} wanted={result.wanted} onOpenProfile={onOpenProfile} onClose={onClose} />)}
        </ul>
      )}
    </div>
  );
};
