"use client";

// Підпис над полем запиту: «На карті 6 із 25 спеціалістів» і тонка смужка частки. Решта без розміщення на карті, але вони
// є на сервісі: без цього рядка гість бачить 6 людей і вважає, що інших немає. Лише в режимі «Виконавці».
// Кружок зі стрілкою праворуч розкриває рядок у вікно: що значить «на карті», скільки ще людей і чим вони себе описали.

import { useId } from "react";
import { ChevronDown, X } from "lucide-react";
import { useCoverageMorph } from "@/components/composer/parts/use-coverage-morph";
import { useSpecialistFilters } from "@/components/composer/use-specialist-filters";
import { Button } from "@/components/ui/button";
import { coverageDetails, coverageLabel, coverageSplit } from "@/lib/map/coverage";
import { useStore } from "@/lib/map/filters";
import { offMapTagsStore, specialistsTotalStore, usePerformers } from "@/lib/map/performers";

export namespace SpecialistCoverageTypes {
  /** Поле запиту розкрите (720 px замість 560): вікно має ту саму ширину. */
  export type Props = { expanded?: boolean };
}

export const SpecialistCoverage = ({ expanded = false }: SpecialistCoverageTypes.Props) => {
  // Чистку вибраних груп робить стрічка чипів, тут лише читаємо числа.
  const { mode, active, selectedGroups, shown } = useSpecialistFilters({
    prune: false,
  });
  const onMap = usePerformers().length;
  const total = useStore(specialistsTotalStore);
  const tags = useStore(offMapTagsStore);
  const { open, toggle, rowRef, shellRef, toggleRef, bodyRef } = useCoverageMorph();
  const bodyId = useId();
  const matching = active > 0 || selectedGroups.length > 0 ? shown : null;
  const label = mode === "performers" ? coverageLabel({ onMap, total, matching }) : null;
  if (!label) return null;
  const details = coverageDetails({
    onMap,
    hidden: label.hidden,
    tags: tags.length,
  });
  return (
    <div className="filter-coverage-row" data-expanded={expanded} ref={rowRef}>
      <div className="filter-coverage" data-open={open} ref={shellRef}>
        {/* Закритий рядок сам кнопка: розкривається і по ньому, і по кружку. Розкритий — звичайний текст. */}
        {open ? (
          <p className="filter-coverage-line">
            {label.hidden > 0 && (
              <span className="filter-coverage-bar" aria-hidden>
                <span data-on-map style={{ flexGrow: coverageSplit(label.share) }} />
                <span style={{ flexGrow: 1 - coverageSplit(label.share) }} />
              </span>
            )}
            <span aria-live="polite">{label.text}</span>
            {label.hidden > 0 && !open && <span className="filter-coverage-note">ще {label.hidden} без розміщення на карті</span>}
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
            {label.hidden > 0 && !open && <span className="filter-coverage-note">ще {label.hidden} без розміщення на карті</span>}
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
  );
};
