"use client";

import { useEffect, useRef } from "react";
import { cityFilter, filterTags, groupFilter, onlineFilter } from "@/lib/map/filters";
import { usePerformerSnapshot } from "@/lib/map/performers";
import { specialistSearchInput } from "@/lib/map/request-tags";
import { useSpecialistResults } from "@/lib/map/use-specialist-results";
import { useStore } from "@/lib/store";
import { hasPendingExplicitSearch, hasPendingImportedSearch, trackSearchResultsShown } from "@/lib/telemetry/first-visit";
import type { FirstVisitTypes } from "@/lib/telemetry/first-visit.types";

export const useSpecialistResultTelemetry = (presentation: FirstVisitTypes.SearchResult["presentation"], visible: boolean) => {
  const result = useSpecialistResults();
  const { hasResult } = usePerformerSnapshot();
  const draft = useStore(specialistSearchInput);
  const groups = useStore(groupFilter);
  const cities = useStore(cityFilter);
  const pickedTags = useStore(filterTags);
  const online = useStore(onlineFilter);
  const previous = useRef<{ draft: typeof draft; groups: typeof groups; cities: typeof cities; pickedTags: typeof pickedTags; online: boolean }>(null);
  const count = result.ids.length;
  const hasTags = result.wanted.length > 0;
  useEffect(() => {
    if (!visible || !hasResult) return;
    const before = previous.current;
    previous.current = { draft, groups, cities, pickedTags, online };
    const filtered = before
      ? before.groups !== groups || before.cities !== cities || before.pickedTags !== pickedTags || before.online !== online
      : groups.length > 0 || cities.length > 0 || pickedTags.length > 0 || online;
    const origin = hasPendingExplicitSearch() ? "explicit"
      : hasPendingImportedSearch() ? "import"
      : filtered ? "filter"
      : draft.hasDescription || draft.tags.length ? "input"
      : "initial";
    trackSearchResultsShown({ count, origin, hasTags, presentation });
  }, [visible, hasResult, draft, groups, cities, pickedTags, online, count, hasTags, presentation]);
};
