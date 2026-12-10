"use client";

// Підпис над полем запиту: «На карті 6 із 25 спеціалістів» і тонка смужка частки. Решта без розміщення на карті, але вони
// є на сервісі: без цього рядка гість бачить 6 людей і вважає, що інших немає. Лише в режимі «Виконавці».

import { useSpecialistFilters } from "@/components/composer/use-specialist-filters";
import { coverageLabel, coverageSplit } from "@/lib/map/coverage";
import { useStore } from "@/lib/map/filters";
import { specialistsTotalStore, usePerformers } from "@/lib/map/performers";

export const SpecialistCoverage = () => {
  // Чистку вибраних груп робить стрічка чипів, тут лише читаємо числа.
  const { mode, active, selectedGroups, shown } = useSpecialistFilters({ prune: false });
  const onMap = usePerformers().length;
  const total = useStore(specialistsTotalStore);
  const matching = active > 0 || selectedGroups.length > 0 ? shown : null;
  const label = mode === "performers" ? coverageLabel({ onMap, total, matching }) : null;
  if (!label) return null;
  return (
    <div className="filter-coverage-row">
      <p className="filter-coverage" aria-live="polite">
        {label.hidden > 0 && (
          <span className="filter-coverage-bar" aria-hidden>
            <span data-on-map style={{ flexGrow: coverageSplit(label.share) }} />
            <span style={{ flexGrow: 1 - coverageSplit(label.share) }} />
          </span>
        )}
        <span>{label.text}</span>
        {label.hidden > 0 && <span className="filter-coverage-note">ще {label.hidden} без розміщення на карті</span>}
      </p>
    </div>
  );
};
