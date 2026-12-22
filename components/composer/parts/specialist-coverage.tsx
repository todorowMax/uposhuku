"use client";

// Підпис над полем запиту: «На карті 6 із 25 спеціалістів» і тонка смужка частки. Решта без розміщення на карті, але вони
// є на сервісі: без цього рядка гість бачить 6 людей і вважає, що інших немає. Лише в режимі «Виконавці».
// Кружок зі стрілкою праворуч розкриває рядок у вікно: що значить «на карті», скільки ще людей і чим вони себе описали.

import { useId, useSyncExternalStore } from "react";
import { ChevronDown, X } from "lucide-react";
import { useCoverageMorph } from "@/components/composer/parts/use-coverage-morph";
import { useSpecialistFilters } from "@/components/composer/use-specialist-filters";
import { useSpecialistResultTelemetry } from "@/components/composer/use-specialist-result-telemetry";
import { Button } from "@/components/ui/button";
import { coverageDetails, coverageLabel, coverageSplit } from "@/lib/map/coverage";
import { filterPanelOpen } from "@/lib/map/filters";
import { getMapSupport, subscribeMapSupport } from "@/lib/map/map-unsupported";
import { loadRealPerformers, usePerformerSnapshot, type PerformerSnapshot } from "@/lib/map/performers";
import { specialistListStore } from "@/lib/map/specialist-list";
import { useStore } from "@/lib/store";

export namespace SpecialistCoverageTypes {
  /** Поле запиту розкрите (720 px замість 560): вікно має ту саму ширину. */
  export type Props = { expanded?: boolean };
}

const availabilityMessage = (status: PerformerSnapshot["status"], hasResult: boolean) => {
  if (hasResult) return "На карті поки немає спеціалістів";
  return status === "error" ? "Не вдалося завантажити спеціалістів" : "Шукаємо спеціалістів…";
};

const CoverageFeedback = ({ status, unrecognized, noMatches }: {
  status: PerformerSnapshot["status"]; unrecognized: boolean; noMatches: boolean;
}) => (
  <>
    {unrecognized && <p role="status">Не вдалося визначити послугу. Додайте тег.</p>}
    {status === "stale" && <p role="status">Показуємо попередні результати.</p>}
    {(status === "error" || status === "stale") && (
      <Button variant="bare" className="filter-chip" onClick={() => void loadRealPerformers()}>Спробувати ще раз</Button>
    )}
    {noMatches && (
      <Button variant="bare" className="filter-chip" onClick={() => filterPanelOpen.set(true)}>Змінити фільтри</Button>
    )}
  </>
);

export const SpecialistCoverage = ({ expanded = false }: SpecialistCoverageTypes.Props) => {
  const { background, mode, restricted, shown, unrecognized } = useSpecialistFilters();
  const { performers, total, offMapTags: tags, status, hasResult } = usePerformerSnapshot();
  const { open, toggle, rowRef, shellRef, toggleRef, bodyRef } = useCoverageMorph();
  const bodyId = useId();
  const mapSupport = useSyncExternalStore(subscribeMapSupport, getMapSupport, () => "pending");
  const list = useStore(specialistListStore);
  useSpecialistResultTelemetry(mapSupport === "unsupported" ? "fallback" : "map", mode === "performers" && list.status === "closed");
  if (mode !== "performers") return null;
  const onMap = performers.length;
  const label = hasResult ? coverageLabel({ onMap, total, matching: restricted ? shown : null }) : null;
  const noMatches = restricted && shown === 0 && hasResult;
  const backgroundMessage = mapSupport === "ok" && background.length > 0 ? "Збігів немає. На карті показано всіх" : null;
  const message = backgroundMessage ?? label?.text ?? availabilityMessage(status, hasResult);
  const notices = unrecognized || status === "stale";
  const feedback = <CoverageFeedback status={status} unrecognized={unrecognized} noMatches={noMatches} />;
  if (!label || noMatches) {
    return (
      <div className="filter-coverage-feedback" data-expanded={expanded}>
        <p role="status">{message}</p>
        {feedback}
      </div>
    );
  }
  const details = coverageDetails({
    onMap,
    hidden: label.hidden,
    tags: tags.length,
  });
  return (
    <>
      {notices && <div className="filter-coverage-feedback" data-expanded={expanded}>{feedback}</div>}
      <div className="filter-coverage-row" data-expanded={expanded} ref={rowRef}>
        <div className="filter-coverage" data-open={open} ref={shellRef}>
          {/* Закритий рядок сам кнопка: розкривається і по ньому, і по кружку. Розкритий рядок показує звичайний текст. */}
          {open ? (
            <p className="filter-coverage-line">
              {label.hidden > 0 && (
                <span className="filter-coverage-bar" aria-hidden>
                  <span data-on-map style={{ flexGrow: coverageSplit(label.share) }} />
                  <span style={{ flexGrow: 1 - coverageSplit(label.share) }} />
                </span>
              )}
              <span aria-live="polite">{label.text}</span>
              </p>
          ) : (
            <Button variant="bare" className="filter-coverage-line" aria-expanded={false} onClick={toggle}>
              {label.hidden > 0 && (
                <span className="filter-coverage-bar" aria-hidden>
                  <span data-on-map style={{ flexGrow: coverageSplit(label.share) }} />
                  <span style={{ flexGrow: 1 - coverageSplit(label.share) }} />
                </span>
              )}
              <span aria-live="polite">{label.text}</span>
              {label.hidden > 0 && <span className="filter-coverage-note">ще {label.hidden} без розміщення на карті</span>}
            </Button>
          )}
          {open && (
            <div className="filter-coverage-body" id={bodyId} ref={bodyRef} role="region" aria-label="Спеціалісти на платформі">
              <p>{details.onMapNote}</p>
              {details.offMapNote && <p>{details.offMapNote}</p>}
              {details.tagsTitle && <p className="filter-coverage-tags-title">{details.tagsTitle}</p>}
              {details.tagsTitle && (
                <ul className="filter-coverage-tags">
                  {tags.map((tag) => (
                    <li key={tag.id}>
                      {tag.label} <span>{tag.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        <Button
          variant="bare"
          ref={toggleRef}
          className="filter-coverage-toggle"
          aria-expanded={open}
          aria-controls={open ? bodyId : undefined}
          aria-label={open ? "Закрити пояснення" : "Що означає цей рядок"}
          onClick={toggle}
          data-open={open}
        >
          <ChevronDown aria-hidden data-icon="open" size={14} strokeWidth={2.4} />
          <X aria-hidden data-icon="close" size={16} strokeWidth={2.4} />
        </Button>
      </div>
    </>
  );
};
