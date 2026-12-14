"use client";

// components/composer/use-specialist-filters.ts
//
// Стан фільтрів карти: групи спеціалістів з лічильниками, скільки людей покаже панель, число ввімкнених фільтрів.
// Розмітка в `specialist-filters.tsx` і `parts/`.

import { allPerformersStore, mapModeStore } from "@/lib/feed/map-requests";
import { cityFilter, filterTags, groupFilter, onlineFilter, toggleIn, useStore } from "@/lib/map/filters";
import { useSpecialistResults } from "@/lib/map/use-specialist-results";
import { trackFirstVisitFilter } from "@/lib/telemetry/first-visit";
import { EVENTS, track } from "@/lib/telemetry/track";

export const toggleGroup = (id: string) => {
  trackFirstVisitFilter();
  track(EVENTS.filterGroupToggled, { group: id, on: !groupFilter.get().includes(id) });
  toggleIn(groupFilter, id);
};
export const toggleCity = (id: string) => {
  trackFirstVisitFilter();
  track(EVENTS.filterCityToggled, { city: id, on: !cityFilter.get().includes(id) });
  toggleIn(cityFilter, id);
};
export const toggleTag = (id: string) => {
  trackFirstVisitFilter();
  track(EVENTS.filterTagToggled, { tag: id, on: !filterTags.get().includes(id) });
  toggleIn(filterTags, id);
};

/** Для `TagPicker`: вибір тегу завжди приймається (ліміту в фільтрі немає). */
export const pickTag = (id: string) => {
  toggleTag(id);
  return true;
};

export const useSpecialistFilters = () => {
  const selectedGroups = useStore(groupFilter);
  const cities = useStore(cityFilter);
  const online = useStore(onlineFilter);
  const pickedTags = useStore(filterTags);
  const mode = useStore(mapModeStore);
  const allPerformers = useStore(allPerformersStore);
  const results = useSpecialistResults();
  const active = selectedGroups.length + cities.length + pickedTags.length + Number(online);

  return { selectedGroups, ...results, shown: results.ids.length, active, mode, allPerformers };
};

export type SpecialistFiltersState = ReturnType<typeof useSpecialistFilters>;
